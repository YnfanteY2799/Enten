import { parseAddKind, parseShareTab, parseSourcesTab, summarize, toSourceEntry, type AddKind, type SourcesTab } from "./utils/index.ts";
import ShareListDialog from "./parts/ShareListDialog.tsx";
import { reposListOptions, sourcesPageOptions } from "@/api/Sources/index.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import useSourcesRefresh from "./utils/useSourcesRefresh.ts";
import useSourceActions from "./utils/useSourceActions.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import useSourceChecks from "./utils/useSourceChecks.ts";
import useSearchAsks from "./utils/useSearchAsks.ts";
import { useQuery } from "@tanstack/react-query";
import { showToast, useHiddenKeys } from "@/stores/undoStore.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import PageShell from "@/components/ui/Shell/Page.tsx";
import AddSourceDialog from "./parts/AddSourceDialog.tsx";
import SourcesHeader from "./parts/SourcesHeader.tsx";
import SourcesHero from "./parts/SourcesHero.tsx";
import SourcesTabs from "./parts/SourcesTabs.tsx";
import SourceSheet from "./parts/SourceSheet.tsx";
import MoveTitlesDialog from "./parts/MoveTitlesDialog.tsx";
import InstallFileDialog from "./parts/InstallFileDialog.tsx";
import useFileDrop from "@/utils/hooks/useFileDrop.ts";
import { dropMessage } from "@/utils/functions/helpers.ts";
import SourcesSettingsSheet from "./parts/SourcesSettingsSheet.tsx";
import StartGuide from "./parts/StartGuide.tsx";
import AskAll from "./parts/AskAll.tsx";
import useIneligibleNotice from "./utils/useIneligibleNotice.ts";

import type { Repo, Source } from "@/api/Sources/index.ts";

// Constants
const NO_SOURCES: Array<Source> = [];
const NO_REPOS: Array<Repo> = [];
const NO_INSTALLS: { paths: ReadonlyArray<string>; at: number } = { paths: [], at: 0 };

/**
 * Sources page: installed feeds/repos, add/check/reorder, and how Search asks them.
 *
 * Trap: opening the page must not hit the network — only Check / Check all / schedule do. Live sparks/status ride `enten:source-health`.
 *
 * @example
 * ```tsx
 * <Route path="/Sources" element={<SourcesPage />} />
 * ```
 */
export default function SourcesPage(): ReactNode {
	// Refs
	const listRef = useRef<HTMLDivElement>(null);

	// State
	const [hintsHidden, setHintsHidden] = useState<boolean>(false);
	const [addOpen, setAddOpen] = useState<boolean>(false);
	/** `&add=1&kind=…`: which kind the Add dialog opens on. */
	const [addKind, setAddKind] = useState<AddKind | undefined>(undefined);
	/** §4a: the picked or dropped files, one install sheet each; `at` is the one open. A new drop joins the end. */
	const [installQueue, setInstallQueue] = useState<{ paths: ReadonlyArray<string>; at: number }>(NO_INSTALLS);

	// Hooks
	const t = useT();
	const reduceMotion = useReducedMotion() === true;
	const { mode } = useLayout();
	const searchAsks = useSearchAsks();
	const [searchParams, patchParams] = useUrlParams();
	const { refreshSources, refreshRepos } = useSourcesRefresh(mode);
	const { data: listed } = useQuery(sourcesPageOptions(mode));
	const allSources = listed ?? NO_SOURCES;
	const { data: allRepos = NO_REPOS } = useQuery(reposListOptions());
	const hidden = useHiddenKeys();
	useAmbientFocus(null, "calm");
	useIneligibleNotice(mode, listed, setSheetId);

	// §4a: source files dropped anywhere on the page open the install sheet, one file at a time. Dialogs of their own drop targets win.
	const dragging = useFileDrop({
		extensions: ["enten", "json"],
		multiple: true,
		// Share reads a dropped list itself. Opened by a link it registers before the page does, so the page has to step aside.
		enabled: parseShareTab(searchParams.get("share")) === null,
		onDrop: queueInstall,
		onError: (cause): void => {
			const skipped = (cause as { details?: { skipped?: number } }).details?.skipped;
			const text = skipped ? t("sources.file.dropSkipped", { count: skipped }) : dropMessage(cause, t("sources.file.dropKind"), t("sources.file.readError"));
			showToast({ key: "sources-drop", tone: "error", text });
		},
	});

	// Memoized Constants — removed ones wait for their undo toast out of sight.
	const sources = useMemo(() => allSources.filter((source) => !hidden.has(`source-${source.id}`)), [allSources, hidden]);
	const repos = useMemo(() => allRepos.filter((repo) => !hidden.has(`repo-${repo.url}`)), [allRepos, hidden]);

	/** As Search sees them, for the hero and *Ask them all*: one the 18+ filter keeps out counts as resting. */
	const asSearched = useMemo(() => sources.map((source) => (source.ineligible ? { ...source, enabled: false } : source)), [sources]);

	// Dependant Hooks
	const checks = useSourceChecks(mode, sources);
	const actions = useSourceActions({ mode, sources, onRemoved: closeSheetOf, onMoveTitles: openMoveTitles });

	// Memoized Constants
	const entries = useMemo(() => asSearched.map(toSourceEntry), [asSearched]);
	const summary = useMemo(() => summarize(entries), [entries]);
	/** Search's order, for Move titles' pickers and its own pick of *To*. */
	const orderedSources = useMemo(() => [...sources].sort((a, b) => a.priority - b.priority), [sources]);

	// Constants
	const { checkedOnce, checkingIds } = checks;
	/** `&preview=<repo url or host>` looks inside a repository, which happens on Repositories. */
	const previewUrl = searchParams.get("preview");
	const tab = previewUrl ? "repos" : parseSourcesTab(searchParams.get("tab"));
	/** `&sheet=<id>`: the source sheet follows the address, so a link opens it and closing it takes it out. */
	const sheetId = searchParams.get("sheet");
	/** `&share=export|import` opens Share on that side. */
	const shareTab = parseShareTab(searchParams.get("share"));
	// Each opening of Share starts afresh (a new key), and the key holds while it closes so it can animate out.
	const [shareEpoch, setShareEpoch] = useState<number>(0);
	const [lastShareTab, setLastShareTab] = useState(shareTab);
	if (shareTab !== lastShareTab) {
		setLastShareTab(shareTab);
		if (lastShareTab === null) setShareEpoch(shareEpoch + 1);
	}
	const sheetSource = sources.find((source) => source.id === sheetId) ?? null;
	/** F87: `&migrate=<id>` opens Move titles from that source, so a dead source's notice can link straight to it. */
	const migrateFrom = searchParams.get("migrate");
	const installPath = installQueue.paths[installQueue.at] ?? null;
	/** `&start=1` shows *Start here* even when it is done or hidden. */
	const forceStart = searchParams.get("start") === "1";
	const showStart = forceStart || (!hintsHidden && (sources.length === 0 || repos.length === 0 || !checkedOnce));
	/** `&empty=1` shows Installed's empty state whatever is installed. */
	const forceEmpty = searchParams.get("empty") === "1";

	// Functions
	function setTab(next: SourcesTab): void {
		patchParams({ tab: next === "installed" ? null : next, preview: null });
	}

	function setSheetId(id: string | null): void {
		patchParams({ sheet: id });
	}

	function queueInstall(path: string): void {
		setInstallQueue((prev) => ({ ...prev, paths: [...prev.paths, path] }));
	}

	/**
	 * The sheet for `at` closed: on to the next file, or empty the queue after the last one.
	 *
	 * Trap: the close button reports the close twice (the sheet, then the dialog root); the second one must not skip a file.
	 */
	function nextInstall(at: number): void {
		setInstallQueue((prev) => {
			if (prev.at !== at) return prev;
			return at + 1 < prev.paths.length ? { ...prev, at: at + 1 } : NO_INSTALLS;
		});
	}

	function openAdd(): void {
		setAddOpen(true);
	}

	function openMoveTitles(id: string): void {
		patchParams({ sheet: null, migrate: id });
	}

	function closeSheetOf(id: string): void {
		patchParams((params) => {
			if (params.get("sheet") === id) params.delete("sheet");
		});
	}

	function testSource(id: string): void {
		void actions.runWithBusy(id, () => checks.checkOne(id));
	}

	function setEnabled(id: string, enabled: boolean, untilItAnswers?: boolean): void {
		void actions.setEnabled(id, enabled, untilItAnswers);
	}

	/** Rests them now, for good or until they answer again, and offers to switch them back on. */
	function restSources(ids: ReadonlyArray<string>, untilItAnswers = false): void {
		if (ids.length === 0) return;
		const name = sources.find((source) => source.id === ids[0])?.name ?? "";
		void actions.setManyEnabled(ids, false, untilItAnswers);
		showToast({
			key: `rest-${ids.join(",")}`,
			text: untilItAnswers
				? t("sources.attention.restedUntil", { count: ids.length, name })
				: ids.length === 1
					? t("sources.attention.rested", { name })
					: t("sources.attention.restedMany", { count: ids.length }),
			undo: () => void actions.setManyEnabled(ids, true),
		});
	}

	/** The hero's status phrase: the Installed list, filtered to *Needs a look*, scrolled into view. */
	function showTrouble(): void {
		patchParams({ tab: null, filter: "look" });
		listRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
	}

	// Effects
	// `&preview=` belongs to Repositories: the tab stays there once the preview closes.
	useEffect(() => {
		if (searchParams.get("preview") && searchParams.get("tab") !== "repos") patchParams({ tab: "repos" });
	}, [searchParams, patchParams]);

	// `&add=1[&kind=rss|torznab|local]` opens Add once; the address lets go of it so a reload does not open it again.
	useEffect(() => {
		if (searchParams.get("add") !== "1") return;
		setAddKind(parseAddKind(searchParams.get("kind")));
		setAddOpen(true);
		patchParams({ add: null, kind: null });
	}, [searchParams, patchParams]);

	return (
		<PageShell>
			<PageShell.Item>
				<SourcesHeader mode={mode} onAdd={openAdd} />
			</PageShell.Item>
			<PageShell.Item>
				<SourcesHero
					sources={asSearched}
					summary={summary}
					healthById={checks.healthById}
					checkingIds={actions.busyId === null ? checkingIds : [...checkingIds, actions.busyId]}
					progress={checks.progress}
					searchAsks={searchAsks.value}
					onCheckAll={(): void => void checks.checkAll()}
					onCheckSource={testSource}
					onCheckSources={(ids): void => void checks.checkMany(ids)}
					onRestSources={restSources}
					onShowTrouble={showTrouble}
					onSearchAsksChange={searchAsks.change}
					onOpenSource={setSheetId}
				/>
			</PageShell.Item>
			<AnimatePresence initial={false}>
				{showStart && (
					<StartGuide
						key="start"
						repoCount={repos.length}
						checked={checkedOnce}
						sourceCount={sources.length}
						onHide={(): void => {
							setHintsHidden(true);
							if (forceStart) patchParams({ start: null });
						}}
						onAddRepository={() => setTab("repos")}
						onPasteFeed={openAdd}
					/>
				)}
			</AnimatePresence>
			{/* With one source there is nothing to compare: its sheet has a search of its own. */}
			{sources.length > 1 && (
				<PageShell.Item>
					<AskAll key={mode} sources={sources} onOpenSource={setSheetId} />
				</PageShell.Item>
			)}
			<PageShell.Item>
				<div ref={listRef} className="scroll-mt-6">
					<SourcesTabs
						mode={mode}
						tab={tab}
						onTabChange={setTab}
						installedCount={sources.length}
						showEmpty={forceEmpty}
						repoCount={repos.length}
						sources={sources}
						repos={repos}
						busyId={actions.busyId}
						checkingIds={checkingIds}
						healthById={checks.healthById}
						testNotes={checks.notes}
						onAddRepository={() => setTab("repos")}
						onPasteFeed={openAdd}
						onOpenSource={setSheetId}
						onTestSource={testSource}
						onMoveSource={(id, direction): void => void actions.move(id, direction)}
						onReorderSources={(ids): void => void actions.reorder(ids)}
						onEnabledChange={setEnabled}
						onBulkEnable={(ids, enabled): void => {
							// Resting is the one that hides sources from Search: Undo switches back on only those that were on.
							if (enabled) void actions.setManyEnabled(ids, true);
							else restSources(ids.filter((id) => sources.find((source) => source.id === id)?.enabled));
						}}
						onBulkCheck={(ids): void => void checks.checkMany(ids)}
						onBulkRemove={(ids): void => actions.removeMany(ids)}
						onMoveTitles={openMoveTitles}
						onReposChanged={refreshRepos}
						onSourcesChanged={refreshSources}
					/>
				</div>
			</PageShell.Item>
			<AddSourceDialog
				open={addOpen}
				mode={mode}
				initialKind={addKind}
				onOpenChange={(open: boolean): void => {
					setAddOpen(open);
					if (!open) setAddKind(undefined);
				}}
				onAdded={(): void => {
					refreshSources();
					refreshRepos();
				}}
				onLookInside={queueInstall}
			/>
			<SourceSheet
				key={`sheet-${sheetSource?.id ?? "closed"}`}
				source={sheetSource}
				busy={sheetSource !== null && (checkingIds.includes(sheetSource.id) || actions.busyId === sheetSource.id)}
				health={sheetSource ? (checks.healthById[sheetSource.id] ?? null) : null}
				onOpenChange={(open: boolean): void => {
					if (!open) setSheetId(null);
				}}
				onTest={(): void => {
					if (sheetSource) testSource(sheetSource.id);
				}}
				onRemove={(): void => {
					if (sheetSource) actions.remove(sheetSource.id);
				}}
				onEnabledChange={(enabled, untilItAnswers): void => {
					if (sheetSource) setEnabled(sheetSource.id, enabled, untilItAnswers);
				}}
				onPrefsSaved={refreshSources}
				onKeyChanged={refreshSources}
				onMoveTitles={(): void => {
					if (sheetSource) openMoveTitles(sheetSource.id);
				}}
				queue={sheetSource ? { position: orderedSources.indexOf(sheetSource) + 1, total: orderedSources.length } : undefined}
				onAskFirst={(): void => {
					if (sheetSource) void actions.moveToFront(sheetSource.id);
				}}
				onMove={(direction): void => {
					if (sheetSource) void actions.move(sheetSource.id, direction);
				}}
			/>
			<MoveTitlesDialog
				key={`move-${migrateFrom ?? "closed"}`}
				open={migrateFrom !== null}
				mode={mode}
				sources={orderedSources}
				fromId={migrateFrom}
				onOpenChange={(open: boolean): void => {
					if (!open) patchParams({ migrate: null });
				}}
				onMoved={refreshSources}
			/>
			<InstallFileDialog
				key={installPath === null ? "install-closed" : `install-${installQueue.at}-${installPath}`}
				path={installPath}
				position={{ at: installQueue.at + 1, of: installQueue.paths.length }}
				mode={mode}
				onOpenChange={(open: boolean): void => {
					if (!open) nextInstall(installQueue.at);
				}}
				onInstalled={(): void => {
					refreshSources();
					refreshRepos();
				}}
			/>
			<AnimatePresence>
				{dragging && (
					<m.div
						key="drop"
						aria-hidden
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={{ duration: reduceMotion ? 0 : 0.15 }}
						className="pointer-events-none fixed inset-3 z-50 grid place-items-center rounded-[28px] border-2 border-dashed border-primary bg-primary/[0.06]"
					>
						<span className="rounded-full bg-card px-5 py-2.5 font-heading text-[18px] font-bold text-primary shadow-lg">{t("sources.file.drop")}</span>
					</m.div>
				)}
			</AnimatePresence>
			<ShareListDialog
				key={shareEpoch}
				open={shareTab !== null}
				initialTab={shareTab ?? "export"}
				onOpenChange={(open: boolean): void => {
					if (!open) patchParams({ share: null });
				}}
				onApplied={(): void => {
					refreshSources();
					refreshRepos();
				}}
			/>
			<SourcesSettingsSheet open={searchParams.get("settings") === "1"} onOpenChange={(open: boolean): void => patchParams({ settings: open ? "1" : null })} />
		</PageShell>
	);
}
