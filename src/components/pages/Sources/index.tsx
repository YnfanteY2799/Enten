import { parseSourcesTab, summarize, toSourceEntry, type SourcesTab } from "./utils/index.ts";
import { reposListOptions, sourcesListOptions } from "@/api/Sources/index.ts";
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

import type { Repo, Source } from "@/api/Sources/index.ts";

// Constants
const NO_SOURCES: Array<Source> = [];
const NO_REPOS: Array<Repo> = [];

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
	const [sheetId, setSheetId] = useState<string | null>(null);
	/** §4a: the picked or dropped file the install sheet is reading. */
	const [installPath, setInstallPath] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const reduceMotion = useReducedMotion() === true;
	const { mode } = useLayout();
	const searchAsks = useSearchAsks();
	const [searchParams, patchParams] = useUrlParams();
	const { refreshSources, refreshRepos } = useSourcesRefresh(mode);
	const { data: allSources = NO_SOURCES } = useQuery(sourcesListOptions(mode));
	const { data: allRepos = NO_REPOS } = useQuery(reposListOptions());
	const hidden = useHiddenKeys();
	useAmbientFocus(null, "calm");

	// §4a: a source file dropped anywhere on the page opens the install sheet. Dialogs of their own drop targets win.
	const dragging = useFileDrop({
		extensions: ["enten", "json"],
		onDrop: setInstallPath,
		onError: (cause): void => {
			showToast({ key: "sources-drop", tone: "error", text: dropMessage(cause, t("sources.file.dropKind"), t("sources.file.readError")) });
		},
		enabled: installPath === null,
	});

	// Memoized Constants — removed ones wait for their undo toast out of sight.
	const sources = useMemo(() => allSources.filter((source) => !hidden.has(`source-${source.id}`)), [allSources, hidden]);
	const repos = useMemo(() => allRepos.filter((repo) => !hidden.has(`repo-${repo.url}`)), [allRepos, hidden]);

	// Dependant Hooks
	const checks = useSourceChecks(mode, sources);
	const actions = useSourceActions({ mode, sources, onRemoved: closeSheetOf, onMoveTitles: openMoveTitles });

	// Memoized Constants
	const entries = useMemo(() => sources.map(toSourceEntry), [sources]);
	const summary = useMemo(() => summarize(entries), [entries]);
	/** Search's order, for Move titles' pickers and its own pick of *To*. */
	const orderedSources = useMemo(() => [...sources].sort((a, b) => a.priority - b.priority), [sources]);

	// Constants
	const { checkedOnce, checkingIds } = checks;
	const tab = parseSourcesTab(searchParams.get("tab"));
	const sheetSource = sources.find((source) => source.id === sheetId) ?? null;
	/** F87: `&migrate=<id>` opens Move titles from that source, so a dead source's notice can link straight to it. */
	const migrateFrom = searchParams.get("migrate");
	const showStart = !hintsHidden && (sources.length === 0 || repos.length === 0 || !checkedOnce);

	// Functions
	function setTab(next: SourcesTab): void {
		patchParams({ tab: next === "installed" ? null : next });
	}

	function openAdd(): void {
		setAddOpen(true);
	}

	function openMoveTitles(id: string): void {
		setSheetId(null);
		patchParams({ migrate: id });
	}

	function closeSheetOf(id: string): void {
		setSheetId((prev) => (prev === id ? null : prev));
	}

	function testSource(id: string): void {
		void actions.runWithBusy(id, () => checks.checkOne(id));
	}

	function setEnabled(id: string, enabled: boolean): void {
		void actions.setEnabled(id, enabled);
	}

	/** Rests them now and offers to switch them back on. */
	function restSources(ids: ReadonlyArray<string>): void {
		if (ids.length === 0) return;
		const name = sources.find((source) => source.id === ids[0])?.name ?? "";
		void actions.setManyEnabled(ids, false);
		showToast({
			key: `rest-${ids.join(",")}`,
			text: ids.length === 1 ? t("sources.attention.rested", { name }) : t("sources.attention.restedMany", { count: ids.length }),
			undo: () => void actions.setManyEnabled(ids, true),
		});
	}

	/** The hero's status phrase: the Installed list, filtered to *Needs a look*, scrolled into view. */
	function showTrouble(): void {
		patchParams({ tab: null, filter: "look" });
		listRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
	}

	// Effects
	useEffect(() => {
		if (searchParams.get("add") !== "1") return;
		setAddOpen(true);
		patchParams({ add: null });
	}, [searchParams, patchParams]);

	useEffect(() => {
		const sheet = searchParams.get("sheet");
		if (sheet) setSheetId(sheet);
	}, [searchParams]);

	return (
		<PageShell>
			<PageShell.Item>
				<SourcesHeader mode={mode} onAdd={openAdd} />
			</PageShell.Item>
			<PageShell.Item>
				<SourcesHero
					sources={sources}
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
						onHide={() => setHintsHidden(true)}
						onAddRepository={() => setTab("repos")}
						onPasteFeed={openAdd}
					/>
				)}
			</AnimatePresence>
			<PageShell.Item>
				<div ref={listRef} className="scroll-mt-6">
					<SourcesTabs
						mode={mode}
						tab={tab}
						onTabChange={setTab}
						installedCount={sources.length}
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
				onOpenChange={setAddOpen}
				onAdded={(): void => {
					refreshSources();
					refreshRepos();
				}}
				onLookInside={setInstallPath}
			/>
			<SourceSheet
				key={sheetSource?.id ?? "closed"}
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
				onEnabledChange={(enabled: boolean): void => {
					if (sheetSource) setEnabled(sheetSource.id, enabled);
				}}
				onPrefsSaved={refreshSources}
				onMoveTitles={(): void => {
					if (sheetSource) openMoveTitles(sheetSource.id);
				}}
			/>
			<MoveTitlesDialog
				key={migrateFrom ?? "closed"}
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
				key={installPath ?? "closed"}
				path={installPath}
				mode={mode}
				onOpenChange={(open: boolean): void => {
					if (!open) setInstallPath(null);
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
			<SourcesSettingsSheet open={searchParams.get("settings") === "1"} onOpenChange={(open: boolean): void => patchParams({ settings: open ? "1" : null })} />
		</PageShell>
	);
}
