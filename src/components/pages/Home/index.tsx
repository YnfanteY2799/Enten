import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { sourcePromptDone, finishSourcePrompt } from "./utils/sourcePrompt.ts";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import HomeSourcePrompt from "./parts/HomeSourcePrompt.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useState, type ReactNode } from "react";
import HomeSection from "./parts/HomeSection.tsx";
import { homeBlockDataOptions, homeBuilderOptions } from "@/api/Home/index.ts";
import { libraryEmpty, nothingYet } from "./utils/examples.ts";
import WaitingSections from "./parts/WaitingSections.tsx";
import { needsLibrary } from "./utils/catalog.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import HomeHeader from "./parts/HomeHeader.tsx";
import EditBoard from "./parts/EditBoard.tsx";
import { HOME_FACES } from "./utils/faces.ts";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useReducedMotion } from "motion/react";
import { useNavigate } from "react-router";
import useBoard from "./utils/useBoard.ts";

/**
 * Home (F32): the sections you put on it, in your order, one board per mode. The page itself only holds them; every section brings its own
 * look and data (`HomeSection`), and Spotlight, the one with a pond, can be taken off like any other.
 *
 * While the library is empty, the sections only it can fill are gathered at the bottom (`WaitingSections`).
 *
 * *Customize* (`?edit=1`) arranges it in place. *Sections* opens the builder, where sections are picked and set up.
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
	const [searchParams, patchParams] = useUrlParams();
	const { data: sources = [] } = useQuery({ ...sourcesListOptions(mode), enabled: isTauriRuntime() });
	const client = useQueryClient();
	useAmbientFocus(null, "hero");
	// A download that finishes or goes away while Home is open. Both read this computer only, so asking again is cheap.
	useTauriEvent("enten:torrent-event", () => {
		for (const { id, type } of board.blocks)
			if (type === "hero" || type === "recently_downloaded") void client.invalidateQueries({ queryKey: homeBlockDataOptions(mode, id).queryKey });
	});

	// State
	const [answered, setAnswered] = useState<string | null>(null);
	/** The section just added from the prompt: the page scrolls to it. */
	const [fresh, setFresh] = useState<string | null>(null);

	// Constants
	const editing = searchParams.get("edit") === "1";
	const shown = board.blocks.filter((block) => block.config.hidden !== true);
	const source = sources.find((candidate) => candidate.enabled);
	const local = shown.filter((block) => needsLibrary(block.type));
	/** The same answers the sections themselves ask for. */
	const answers = useQueries({ queries: local.map((block) => ({ ...homeBlockDataOptions(mode, block.id), enabled: isTauriRuntime() && !editing })) });
	const lacking = new Set(local.filter((_, index) => nothingYet(answers[index]?.data)).map((block) => block.id));
	const library = useQuery({ ...homeBuilderOptions(mode), enabled: isTauriRuntime() && lacking.size > 1 });
	const bare = library.data !== undefined && libraryEmpty(library.data);
	/** One alone keeps its place: there is nothing to gather. */
	const waiting = bare && lacking.size > 1 ? shown.filter((block) => lacking.has(block.id)) : [];
	const settling = lacking.size > 1 && library.isPending;
	const ask =
		source !== undefined &&
		!editing &&
		!board.loading &&
		answered !== mode &&
		!sourcePromptDone(mode) &&
		!board.blocks.some((block) => block.type === "source_latest");

	// Effects
	useEffect(() => {
		if (fresh === null) return;
		document.getElementById(`section-${fresh}`)?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
		setFresh(null);
	}, [fresh, reduced]);

	// Functions
	function answer(sourceId: string | null): void {
		finishSourcePrompt(mode);
		setAnswered(mode);
		if (sourceId !== null) setFresh(board.add("source_latest", { sourceId }));
	}

	return (
		<PageShell key={mode} className="flex flex-col gap-11">
			<PageShell.Item className="-mb-6">
				<HomeHeader
					mode={mode}
					editing={editing}
					onReset={(): void => board.start("default")}
					onToggleEdit={(): void => patchParams({ edit: editing ? null : "1" })}
				/>
			</PageShell.Item>
			{ask && (
				<PageShell.Item className="-mt-5">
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
			) : editing ? (
				<PageShell.Item>
					<EditBoard board={board} />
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
				<>
					{shown
						.filter((block) => !waiting.includes(block))
						.map((block) => (
							<PageShell.Item key={block.id} id={`section-${block.id}`}>
								<HomeSection block={block} hold={settling && lacking.has(block.id)} />
							</PageShell.Item>
						))}
					{waiting.length > 0 && (
						<PageShell.Item key="waiting">
							<WaitingSections mode={mode} blocks={waiting} hasSource={sources.length > 0} lead={!shown.some((block) => block.type === "hero")} />
						</PageShell.Item>
					)}
				</>
			)}
		</PageShell>
	);
}
