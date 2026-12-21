import { parseSourcesTab, summarize, toSourceEntry, type SourcesTab } from "./utils/index.ts";
import { reposListOptions, sourcesListOptions } from "@/api/Sources/index.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import useSourcesRefresh from "./utils/useSourcesRefresh.ts";
import useSourceActions from "./utils/useSourceActions.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import useSourceChecks from "./utils/useSourceChecks.ts";
import useSearchAsks from "./utils/useSearchAsks.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { useHiddenKeys } from "@/stores/undoStore.ts";
import { AnimatePresence } from "motion/react";
import PageShell from "@/components/ui/Shell/Page.tsx";
import AddSourceDialog from "./parts/AddSourceDialog.tsx";
import SourcesHeader from "./parts/SourcesHeader.tsx";
import SourcesHero from "./parts/SourcesHero.tsx";
import SourcesTabs from "./parts/SourcesTabs.tsx";
import SourceSheet from "./parts/SourceSheet.tsx";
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
	// State
	const [hintsHidden, setHintsHidden] = useState<boolean>(false);
	const [addOpen, setAddOpen] = useState<boolean>(false);
	const [sheetId, setSheetId] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const searchAsks = useSearchAsks();
	const [searchParams, patchParams] = useUrlParams();
	const { refreshSources, refreshRepos } = useSourcesRefresh(mode);
	const { data: allSources = NO_SOURCES } = useQuery(sourcesListOptions(mode));
	const { data: allRepos = NO_REPOS } = useQuery(reposListOptions());
	const hidden = useHiddenKeys();
	useAmbientFocus(null, "calm");

	// Memoized Constants — removed ones wait for their undo toast out of sight.
	const sources = useMemo(() => allSources.filter((source) => !hidden.has(`source-${source.id}`)), [allSources, hidden]);
	const repos = useMemo(() => allRepos.filter((repo) => !hidden.has(`repo-${repo.url}`)), [allRepos, hidden]);

	// Dependant Hooks
	const checks = useSourceChecks(mode, sources);
	const actions = useSourceActions({ mode, sources, onRemoved: closeSheetOf });

	// Memoized Constants
	const entries = useMemo(() => sources.map(toSourceEntry), [sources]);
	const summary = useMemo(() => summarize(entries), [entries]);

	// Constants
	const { checkedOnce, checkingIds } = checks;
	const tab = parseSourcesTab(searchParams.get("tab"));
	const sheetSource = sources.find((source) => source.id === sheetId) ?? null;
	const showStart = !hintsHidden && (sources.length === 0 || repos.length === 0 || !checkedOnce);
	const lastCheck = !searchAsks.ready ? t("sources.hero.check.loading") : checkedOnce ? t("sources.hero.check.justNow") : t("sources.hero.check.never");

	// Functions
	function setTab(next: SourcesTab): void {
		patchParams({ tab: next === "installed" ? null : next });
	}

	function openAdd(): void {
		setAddOpen(true);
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
					sources={entries}
					summary={summary}
					lastCheck={lastCheck}
					searchAsks={searchAsks.value}
					checking={checkingIds.length > 0}
					onCheckAll={(): void => void checks.checkAll()}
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
					healthById={checks.historyById}
					testNotes={checks.notes}
					onAddRepository={() => setTab("repos")}
					onPasteFeed={openAdd}
					onOpenSource={setSheetId}
					onTestSource={testSource}
					onMoveSource={(id, direction): void => void actions.move(id, direction)}
					onReorderSources={(ids): void => void actions.reorder(ids)}
					onEnabledChange={setEnabled}
					onBulkEnable={(ids, enabled): void => void actions.setManyEnabled(ids, enabled)}
					onBulkCheck={(ids): void => void checks.checkMany(ids)}
					onBulkRemove={(ids): void => actions.removeMany(ids)}
					onReposChanged={refreshRepos}
					onSourcesChanged={refreshSources}
				/>
			</PageShell.Item>
			<AddSourceDialog
				open={addOpen}
				mode={mode}
				onOpenChange={setAddOpen}
				onAdded={(): void => {
					refreshSources();
					refreshRepos();
				}}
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
			/>
		</PageShell>
	);
}
