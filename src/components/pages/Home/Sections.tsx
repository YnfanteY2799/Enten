import { homeBlockDataOptions, homeBuilderOptions } from "@/api/Home/index.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { HouseIcon } from "@phosphor-icons/react";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { exampleItems, examplePool, libraryEmpty, nothingYet } from "./utils/examples.ts";
import { seriesByGenreOptions } from "@/api/Search/index.ts";
import { sectionKey, sectionKind } from "./utils/catalog.ts";
import { showToast } from "@/stores/undoStore.ts";
import AddSection from "./parts/AddSection.tsx";
import ReadyMade from "./parts/ReadyMade.tsx";
import SectionEditor from "./parts/SectionEditor.tsx";
import { useReducedMotion } from "motion/react";
import SectionList from "./parts/SectionList.tsx";
import LivePreview from "./parts/LivePreview.tsx";
import PresetRow from "./parts/PresetRow.tsx";
import DesignPicks from "./parts/DesignPicks.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useNavigate } from "react-router";
import useSize from "./utils/useSize.ts";
import useBoard from "./utils/useBoard.ts";
import { widthsFor } from "./utils/width.ts";

import type { SectionKind } from "./utils/catalog.ts";
import type { HomeWidth } from "@/api/Home/index.ts";

const PAPER = "rounded-[26px] border border-border/70 bg-card/85 p-5";
const PILL = "h-10 rounded-full px-4 text-[13.5px]";
const TITLE = "font-heading text-[19px] font-bold";

/**
 * The section builder (F68): pick a design for the page, start from a layout, add a ready-made section, and set up the ones you have beside a live preview. One
 * Home per mode; the sidebar's mode says which. Everything is saved as it changes.
 *
 * `?sel=<id>` opens one section's settings and `?add=1` goes to *Add a section*. While the library is empty, cards and preview show popular series from AniList,
 * marked as examples.
 *
 * @example
 * ```tsx
 * <Route path="/Home/Sections" element={<HomeSectionsPage />} />
 * ```
 */
export default function HomeSectionsPage(): ReactNode {
	// Refs
	const addRef = useRef<HTMLDivElement>(null);
	const editorRef = useRef<HTMLDivElement>(null);

	// State
	/** What is set up until you pick one. */
	const [first, setFirst] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { mode, setMode } = useLayout();
	const navigate = useNavigate();
	const board = useBoard(mode);
	const reduced = Boolean(useReducedMotion());
	const [searchParams, patchParams] = useUrlParams();
	const { value: looks, patch: patchLooks } = useSettingsSlice("home");
	const { data: builder } = useQuery({ ...homeBuilderOptions(mode), enabled: isTauriRuntime() });
	const { data: sources = [] } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	const [pageRef, page] = useSize<HTMLDivElement>();
	useAmbientFocus(null, "calm");

	// Constants
	const { blocks } = board;
	const selected = blocks.find((block) => block.id === searchParams.get("sel")) ?? blocks.find((block) => block.id === first) ?? blocks[0] ?? null;
	// Kept by its id: when it moves, it stays the one being set up.
	if (blocks[0] && !blocks.some((block) => block.id === first)) setFirst(blocks[0].id);
	const other = mode === "anime" ? "manga" : "anime";
	const toAdd = searchParams.get("add") === "1";
	const hidden = blocks.filter((block) => block.config.hidden).length;

	/** What the preview's sections asked for: names for the list, and which ones need examples. It asks for the selected one itself. */
	const known = useQueries({
		queries: blocks.map((block) => ({ ...homeBlockDataOptions(mode, block.id), enabled: isTauriRuntime() && block.id === selected?.id })),
	});
	const abouts = Object.fromEntries(blocks.map((block, index) => [block.id, known[index]?.data?.about]));
	const total = selected ? known[blocks.indexOf(selected)]?.data?.total : undefined;

	const lacking = builder?.previews.some((preview) => preview.items.length === 0) ?? false;
	const shelves = useQuery({ ...seriesByGenreOptions(mode), enabled: isTauriRuntime() && lacking });
	const pool = useMemo(() => examplePool(shelves.data ?? []), [shelves.data]);

	/** A rule of your own that finds nothing in a library with series says so: that is its answer. */
	const bare = builder !== undefined && libraryEmpty(builder);
	const examples = Object.fromEntries(
		blocks.flatMap((block, index) => {
			if (!builder || !nothingYet(known[index]?.data) || (sectionKind(block.type).many && !bare)) return [];
			const items = exampleItems(block.type, pool, mode, block.config.limit);
			return items.length > 0 ? [[block.id, items]] : [];
		}),
	);

	// Effects
	useEffect(() => {
		if (!toAdd || board.loading) return;
		// After the route's own scroll to the top.
		const frame = requestAnimationFrame(() => addRef.current?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" }));
		return (): void => cancelAnimationFrame(frame);
	}, [toAdd, board.loading, reduced]);

	// Functions
	function select(id: string): void {
		patchParams({ sel: id, add: null });
	}

	/** `near`: the settings are beside what was pressed, so they open. From a ready-made card the page stays where it is. */
	function add(kind: SectionKind, near: boolean, before?: string | null, width?: HomeWidth): void {
		const source = sources.find((candidate) => candidate.enabled);
		const fits = width !== undefined && widthsFor(kind.type).includes(width);
		const id = board.add(kind.type, { ...(kind.type === "source_latest" && source && { sourceId: source.id }), ...(fits && { width }) }, before);
		select(id);
		showToast({ key: `home-add:${id}`, tone: "done", text: t("home.builder.added", { name: t(sectionKey("block", kind.type, mode)) }) });
		// It has something to choose, and in one column that is out of sight.
		if (near && kind.many) editorRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
	}

	return (
		<PageShell key={mode} className="flex flex-col gap-7">
			<PageShell.Item className="-mb-5">
				<PageHeader title={t("home.builder.title")} mark="構成" eyebrow={t(`home.builder.eyebrow.${mode}`, { shown: blocks.length - hidden, hidden })}>
					<div className="flex shrink-0 flex-wrap justify-end gap-2">
						<Button type="button" size="lg" variant="outline" className={cn(PILL, "max-md:hidden")} onClick={(): void => setMode(other)}>
							{t(`home.builder.edit.${other}`)}
						</Button>
						<Button type="button" size="lg" className={PILL} onClick={(): void => void navigate("/")}>
							<HouseIcon aria-hidden weight="bold" className="size-4" />
							{t("home.builder.open")}
						</Button>
					</div>
				</PageHeader>
			</PageShell.Item>

			<PageShell.Item className="@container">
				<DesignPicks picked={looks.design[mode]} onPick={(design): void => patchLooks({ design: { ...looks.design, [mode]: design } })} />
			</PageShell.Item>

			<PageShell.Item>
				<PresetRow blocks={blocks} onPick={board.start} />
			</PageShell.Item>

			<PageShell.Item className="@container">
				<ReadyMade
					mode={mode}
					pool={pool}
					blocks={blocks}
					builder={builder}
					onAdd={(kind): void => add(kind, false)}
					onRemove={board.remove}
					loading={builder === undefined || (lacking && shelves.isPending)}
				/>
			</PageShell.Item>

			<PageShell.Item className="@container">
				<div ref={pageRef} className="grid items-start gap-6 @4xl:grid-cols-[minmax(22rem,28.75rem)_minmax(0,1fr)]">
					<div className="flex min-w-0 flex-col gap-5">
						<div className={PAPER}>
							<h2 className={TITLE}>{t("home.builder.list")}</h2>
							<p className="mt-1.5 mb-4 text-[13px] text-pretty text-muted-foreground">
								{t(blocks.length === 0 ? "home.builder.none" : "home.builder.listSay")}
							</p>
							<SectionList board={board} abouts={abouts} selected={selected?.id ?? null} onSelect={select} />
						</div>
						<div ref={addRef} className={cn(PAPER, "scroll-mt-6")}>
							<h2 className={cn(TITLE, "mb-4")}>{t("home.add.cta")}</h2>
							<AddSection mode={mode} blocks={blocks} onAdd={(kind): void => add(kind, true)} onRemove={board.remove} />
						</div>
					</div>
					{selected && (
						// It stays in sight while you go down the list and the chips.
						<div ref={editorRef} className="flex min-w-0 scroll-mt-6 flex-col gap-5 @4xl:sticky @4xl:top-6">
							<div className={PAPER}>
								<SectionEditor
									key={selected.id}
									block={selected}
									total={total}
									builder={builder}
									sources={sources}
									about={abouts[selected.id]}
									onChange={(config): void => board.update(selected.id, config)}
								/>
							</div>
							<LivePreview
								mode={mode}
								board={board}
								design={looks.design[mode]}
								abouts={abouts}
								selected={selected}
								examples={examples}
								pageWidth={page.width}
								onSelect={select}
								onAdd={(kind, before, width): void => add(kind, true, before, width)}
							/>
						</div>
					)}
				</div>
			</PageShell.Item>
		</PageShell>
	);
}
