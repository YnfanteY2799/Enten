import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { sourcePromptDone, finishSourcePrompt } from "./utils/sourcePrompt.ts";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import HomeSourcePrompt from "./parts/HomeSourcePrompt.tsx";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import HomeSection from "./parts/HomeSection.tsx";
import { homeBlockDataOptions, homeBuilderOptions } from "@/api/Home/index.ts";
import { libraryEmpty, nothingYet } from "./utils/examples.ts";
import WaitingSections from "./parts/WaitingSections.tsx";
import { followsLibrary, needsLibrary } from "./utils/catalog.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import HomeHeader from "./parts/HomeHeader.tsx";
import { HOME_FACES } from "./utils/faces.ts";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { m, useReducedMotion, type Variants } from "motion/react";
import { useNavigate } from "react-router";
import useBoard from "./utils/useBoard.ts";
import { BOARD, COLUMNS, widthOf } from "./utils/width.ts";
import { BOARDS, DESIGN_FLOW, DESIGN_ROOT, HomeDesignProvider, marker, partOf } from "./utils/design.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";

import type { Mode } from "@/types/common.ts";

/** The sections come in one after another, like the blocks of any page. */
const PACE: Variants = { hidden: {}, visible: { transition: { staggerChildren: 0.05 } } };

/**
 * Home (F32): the sections you put on it, in your order, one board per mode. The page itself only holds them; every section brings its own
 * look and data (`HomeSection`), and Spotlight, the one with a pond, can be taken off like any other.
 *
 * While the library is empty, the sections only it can fill are gathered at the bottom (`WaitingSections`).
 *
 * *Customize* opens the builder, where sections are picked, arranged and set up.
 *
 * @example
 * ```tsx
 * <Route path="/" element={<HomePage />} />
 * ```
 */
export default function HomePage(): ReactNode {
	// Hooks
	const { mode } = useLayout();
	const t = useT();
	const navigate = useNavigate();
	const reduced = Boolean(useReducedMotion());
	const board = useBoard(mode);
	const { value: looks } = useSettingsSlice("home");
	const { data: sources = [] } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	const client = useQueryClient();
	useAmbientFocus(null, "hero");
	// A download that finishes or goes away while Home is open. Both read this computer only, so asking again is cheap.
	useTauriEvent("enten:torrent-event", () => {
		for (const { id, type } of board.blocks)
			if (type === "hero" || type === "recently_downloaded") void client.invalidateQueries({ queryKey: homeBlockDataOptions(mode, id).queryKey });
	});

	// An episode watched, a file filed, a scan. `useSidebarData` marks the rest stale.
	useTauriEvent<{ mode: Mode }>("enten:library-changed", ({ mode: changed }) => {
		if (changed !== mode) return;
		for (const { id, type } of board.blocks) if (followsLibrary(type)) void client.invalidateQueries({ queryKey: homeBlockDataOptions(mode, id).queryKey });
	});

	// State
	const [answered, setAnswered] = useState<string | null>(null);

	// Refs
	/** The section just added from the prompt: the page scrolls to it once the board has it. */
	const freshRef = useRef<string | null>(null);

	// Constants
	const design = looks.design[mode];
	const shown = board.blocks.filter((block) => block.config.hidden !== true);
	const source = sources.find((candidate) => candidate.enabled);
	const local = shown.filter((block) => needsLibrary(block.type));
	/** The same answers the sections themselves ask for. */
	const answers = useQueries({ queries: local.map((block) => ({ ...homeBlockDataOptions(mode, block.id), enabled: isTauriRuntime() })) });
	const lacking = new Set(local.filter((_, index) => nothingYet(answers[index]?.data)).map((block) => block.id));
	const library = useQuery({ ...homeBuilderOptions(mode), enabled: isTauriRuntime() && lacking.size > 1 });
	const bare = library.data !== undefined && libraryEmpty(library.data);
	/** One alone keeps its place: there is nothing to gather. */
	const gathers = bare && lacking.size > 1;
	const waiting = gathers ? shown.filter((block) => lacking.has(block.id)) : [];
	const placed = gathers ? shown.filter((block) => !lacking.has(block.id)) : shown;
	const settling = lacking.size > 1 && library.isPending;
	const ask =
		source !== undefined && !board.loading && answered !== mode && !sourcePromptDone(mode) && !board.blocks.some((block) => block.type === "source_latest");

	// Effects
	useEffect(() => {
		const fresh = freshRef.current;
		if (fresh === null || !board.blocks.some((block) => block.id === fresh)) return;
		freshRef.current = null;
		document.getElementById(`section-${fresh}`)?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
	}, [board.blocks, reduced]);

	// Functions
	function answer(sourceId: string | null): void {
		finishSourcePrompt(mode);
		setAnswered(mode);
		if (sourceId !== null) freshRef.current = board.add("source_latest", { sourceId });
	}

	return (
		<HomeDesignProvider value={design}>
			<PageShell key={mode} data-design={marker(design)} className={cn("flex flex-col", DESIGN_FLOW[design], DESIGN_ROOT[design])}>
				<PageShell.Item className={design === "original" ? "-mb-6" : undefined}>
					<HomeHeader mode={mode} />
				</PageShell.Item>
				{ask && (
					<PageShell.Item className={design === "original" ? "-mt-5" : undefined}>
						<HomeSourcePrompt sourceName={source.name} onAccept={(): void => answer(source.id)} onDismiss={(): void => answer(null)} />
					</PageShell.Item>
				)}
				{board.failed ? (
					<PageShell.Item>
						<KaomojiEmpty
							kind="home-layout-failed"
							faces={HOME_FACES.error}
							line={t("home.error.load")}
							action={
								<Button type="button" variant="outline" className="rounded-full px-4" onClick={board.retry}>
									{t("home.retry")}
								</Button>
							}
						/>
					</PageShell.Item>
				) : !board.loading && shown.length === 0 ? (
					<PageShell.Item>
						<KaomojiEmpty
							kind="home-bare"
							faces={HOME_FACES.no_source}
							line={t("home.bare.line")}
							hint={t("home.bare.hint")}
							action={
								<Button type="button" className="rounded-full px-4" onClick={(): void => void navigate("/Home/Sections?add=1")}>
									{t("home.add.cta")}
								</Button>
							}
						/>
					</PageShell.Item>
				) : (
					<div className={cn("@container flex flex-col", DESIGN_FLOW[design])}>
						<m.div variants={PACE} className={cn(BOARD, BOARDS[design], "empty:hidden")}>
							{placed.map((block) => (
								<PageShell.Item key={block.id} id={`section-${block.id}`} className={COLUMNS[widthOf(block)]}>
									<HomeSection block={block} part={partOf(block, placed)} hold={settling && lacking.has(block.id)} />
								</PageShell.Item>
							))}
						</m.div>
						{waiting.length > 0 && (
							<PageShell.Item key="waiting">
								<WaitingSections mode={mode} blocks={waiting} hasSource={sources.length > 0} lead={!shown.some((block) => block.type === "hero")} />
							</PageShell.Item>
						)}
					</div>
				)}
			</PageShell>
		</HomeDesignProvider>
	);
}
