import { homeBlockDataOptions, homeBuilderOptions } from "@/api/Home/index.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { ListIcon, PlusIcon, SwatchesIcon } from "@phosphor-icons/react";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, type ReactNode } from "react";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SectionGallery from "./parts/SectionGallery.tsx";
import SectionEditor from "./parts/SectionEditor.tsx";
import { useReducedMotion } from "motion/react";
import SectionList from "./parts/SectionList.tsx";
import HomeSection from "./parts/HomeSection.tsx";
import PresetRow from "./parts/PresetRow.tsx";
import { useNavigate } from "react-router";
import useBoard from "./utils/useBoard.ts";

import type { SectionKind } from "./utils/catalog.ts";

const PAPER = "rounded-[26px] border border-border/70 bg-card/70 p-5 dark:bg-card/55";

/**
 * The section builder (F68): start from a layout, set up the sections you have with a live preview, and pick more from the gallery. One
 * Home per mode; the sidebar's mode says which. Everything is saved as it changes.
 *
 * `?sel=<id>` opens one section's settings and `?add=1` goes to the gallery.
 *
 * @example
 * ```tsx
 * <Route path="/Home/Sections" element={<HomeSectionsPage />} />
 * ```
 */
export default function HomeSectionsPage(): ReactNode {
	// Refs
	const galleryRef = useRef<HTMLDivElement>(null);
	const editorRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const navigate = useNavigate();
	const board = useBoard(mode);
	const reduced = Boolean(useReducedMotion());
	const [searchParams, patchParams] = useUrlParams();
	const { data: builder } = useQuery({ ...homeBuilderOptions(mode), enabled: isTauriRuntime() });
	const { data: sources = [] } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	useAmbientFocus(null, "calm");

	// Constants
	const { blocks } = board;
	const selected = blocks.find((block) => block.id === searchParams.get("sel")) ?? blocks[0] ?? null;
	const toGallery = searchParams.get("add") === "1";
	const hidden = blocks.filter((block) => block.config.hidden).length;

	/** Only what the page has already asked for: the list never makes a source answer by itself. */
	const known = useQueries({
		queries: blocks.map((block) => ({ ...homeBlockDataOptions(mode, block.id), enabled: isTauriRuntime() && block.id === selected?.id })),
	});
	const abouts = Object.fromEntries(blocks.map((block, index) => [block.id, known[index]?.data?.about]));
	const total = selected ? known[blocks.indexOf(selected)]?.data?.total : undefined;

	// Effects
	useEffect(() => {
		if (!toGallery || board.loading) return;
		// After the route's own scroll to the top.
		const frame = requestAnimationFrame(() => galleryRef.current?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" }));
		return (): void => cancelAnimationFrame(frame);
	}, [toGallery, board.loading, reduced]);

	// Functions
	function select(id: string): void {
		patchParams({ sel: id, add: null });
	}

	function add(kind: SectionKind): void {
		const source = sources.find((candidate) => candidate.enabled);
		const id = board.add(kind.type, kind.type === "source_latest" && source ? { sourceId: source.id } : undefined);
		select(id);
		// It has something to choose, and that is up in the settings.
		if (kind.many) editorRef.current?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
	}

	return (
		<PageShell key={mode} className="flex flex-col gap-9">
			<PageShell.Item className="-mb-5">
				<PageHeader title={t("home.builder.title")} mark="構成" eyebrow={t(`home.builder.eyebrow.${mode}`, { shown: blocks.length - hidden, hidden })}>
					<Button type="button" size="lg" className="h-10 rounded-full px-4 text-[13.5px]" onClick={(): void => void navigate("/")}>
						{t("home.builder.open")}
					</Button>
				</PageHeader>
			</PageShell.Item>

			<PageShell.Item className="@container flex flex-col gap-4">
				<SectionTitle icon={SwatchesIcon} mark="型">
					{t("home.presets")}
				</SectionTitle>
				<PresetRow blocks={blocks} onPick={board.start} />
			</PageShell.Item>

			<PageShell.Item className="@container">
				<div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
					<div className={PAPER}>
						<SectionTitle icon={ListIcon} size="sm">
							{t("home.builder.list")}
						</SectionTitle>
						<p className="mt-2 mb-4 text-[13px] text-pretty text-muted-foreground">{t(blocks.length === 0 ? "home.builder.none" : "home.builder.listSay")}</p>
						<SectionList board={board} abouts={abouts} selected={selected?.id ?? null} onSelect={select} />
					</div>
					{selected && (
						<div ref={editorRef} className="flex min-w-0 scroll-mt-6 flex-col gap-5">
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
							<div className="min-w-0">
								<h2 className="mb-2.5 text-[13px] font-medium text-muted-foreground">{t("home.builder.preview")}</h2>
								<div inert className="overflow-hidden rounded-[26px] border border-dashed border-border p-5 select-none">
									<HomeSection quiet key={selected.id} block={selected} />
								</div>
							</div>
						</div>
					)}
				</div>
			</PageShell.Item>

			<PageShell.Item className="@container">
				<div ref={galleryRef} className="flex scroll-mt-6 flex-col gap-6">
					<SectionTitle icon={PlusIcon} mark="棚">
						{t("home.add.cta")}
					</SectionTitle>
					<SectionGallery mode={mode} blocks={blocks} builder={builder} onAdd={add} onRemove={board.remove} />
				</div>
			</PageShell.Item>
		</PageShell>
	);
}
