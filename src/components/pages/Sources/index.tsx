import {
	ipcMessage,
	parseSourcesTab,
	readSearchAsks,
	summarize,
	toSourceEntry,
	type SearchAsks,
	type SourcesTab,
} from "./utils/index.ts";
import {
	reposListOptions,
	sourcesListOptions,
	sourcesRemove,
	sourcesReorder,
	sourcesSetEnabled,
	sourcesTest,
	type Source,
} from "@/api/Sources/index.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import PageShell from "@/components/ui/Shell/Page.tsx";
import AddSourceDialog from "./parts/AddSourceDialog.tsx";
import SourcesHeader from "./parts/SourcesHeader.tsx";
import SourcesHero from "./parts/SourcesHero.tsx";
import SourcesTabs from "./parts/SourcesTabs.tsx";
import SourceSheet from "./parts/SourceSheet.tsx";
import StartGuide from "./parts/StartGuide.tsx";

/**
 * Sources page: installed feeds/repos, add/test/reorder, and how Search asks them.
 *
 * Trap: opening the page must not hit the network — only Test / Check / schedule do. Available browse and Undo toasts are still open.
 *
 * @example
 * ```tsx
 * <Route path="/Sources" element={<SourcesPage />} />
 * ```
 */
export default function SourcesPage(): ReactNode {
	// State
	const [hintsHidden, setHintsHidden] = useState<boolean>(false);
	const [searchAsks, setSearchAsks] = useState<SearchAsks>("all");
	const [addOpen, setAddOpen] = useState<boolean>(false);
	const [sheetId, setSheetId] = useState<string | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [testNotes, setTestNotes] = useState<Record<string, string>>({});
	const [everChecked, setEverChecked] = useState<boolean>(false);
	const [asksReady, setAsksReady] = useState<boolean>(false);

	// Hooks
	const { mode } = useLayout();
	const t = useT();
	const queryClient = useQueryClient();
	const [searchParams, setSearchParams] = useSearchParams();
	const { data: sources = [] } = useQuery(sourcesListOptions(mode));
	const { data: repos = [] } = useQuery(reposListOptions());
	useAmbientFocus(null, "calm");

	// Memoized Constants
	const summary = useMemo(() => summarize(sources.map(toSourceEntry)), [sources]);
	const entries = useMemo(() => sources.map(toSourceEntry), [sources]);
	const sheetSource = useMemo(() => sources.find((source) => source.id === sheetId) ?? null, [sources, sheetId]);

	// Constants
	const tab = parseSourcesTab(searchParams.get("tab"));
	const showStart = !hintsHidden && (sources.length === 0 || repos.length === 0 || !everChecked);
	const lastCheck = !asksReady
		? t("sources.hero.check.loading")
		: everChecked
			? t("sources.hero.check.justNow")
			: t("sources.hero.check.never");

	// Memoized Functions
	const invalidateSources = useCallback((): void => {
		void queryClient.invalidateQueries({ queryKey: ["sources", mode] });
	}, [queryClient, mode]);

	const invalidateRepos = useCallback((): void => {
		void queryClient.invalidateQueries({ queryKey: ["repos"] });
	}, [queryClient]);

	const setTab = useCallback(
		(next: SourcesTab): void => {
			setSearchParams(
				(prev) => {
					const params = new URLSearchParams(prev);
					if (next === "installed") params.delete("tab");
					else params.set("tab", next);
					return params;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	const openAdd = useCallback((): void => {
		setAddOpen(true);
	}, []);

	const onSearchAsksChange = useCallback((next: SearchAsks): void => {
		setSearchAsks(next);
		syncSettingsPatch({ sources: { searchMode: next } });
	}, []);

	const runWithBusy = useCallback(async (id: string, work: () => Promise<void>): Promise<void> => {
		setBusyId(id);
		try {
			await work();
		} finally {
			setBusyId(null);
		}
	}, []);

	const onEnabledChange = useCallback(
		(id: string, enabled: boolean): void => {
			void runWithBusy(id, async () => {
				if (isTauriRuntime()) await sourcesSetEnabled(id, enabled);
				else {
					queryClient.setQueryData<Array<Source>>(["sources", mode], (prev) =>
						(prev ?? []).map((source) => (source.id === id ? { ...source, enabled } : source)),
					);
				}
				invalidateSources();
			});
		},
		[invalidateSources, mode, queryClient, runWithBusy],
	);

	const onRemoveSource = useCallback(
		(id: string): void => {
			void runWithBusy(id, async () => {
				if (isTauriRuntime()) await sourcesRemove(id);
				if (sheetId === id) setSheetId(null);
				invalidateSources();
			});
		},
		[invalidateSources, runWithBusy, sheetId],
	);

	const onTestSource = useCallback(
		(id: string): void => {
			void runWithBusy(id, async () => {
				try {
					const result = isTauriRuntime()
						? await sourcesTest({ sourceId: id })
						: { ok: true, itemCount: 3, latencyMs: 120, note: null };
					setEverChecked(true);
					setTestNotes((prev) => ({
						...prev,
						[id]: result.ok ? `${result.latencyMs} ms · ${result.itemCount} items` : (result.note ?? "Did not answer"),
					}));
				} catch (cause) {
					setTestNotes((prev) => ({ ...prev, [id]: ipcMessage(cause, "Test failed") }));
				}
			});
		},
		[runWithBusy],
	);

	const onMoveSource = useCallback(
		(id: string, direction: -1 | 1): void => {
			const ordered = [...sources].sort((a, b) => a.priority - b.priority);
			const index = ordered.findIndex((source) => source.id === id);
			const swap = index + direction;
			if (index < 0 || swap < 0 || swap >= ordered.length) return;
			const ids = ordered.map((source) => source.id);
			const tmp = ids[index]!;
			ids[index] = ids[swap]!;
			ids[swap] = tmp;
			void runWithBusy(id, async () => {
				if (isTauriRuntime()) await sourcesReorder(mode, ids);
				else {
					queryClient.setQueryData<Array<Source>>(["sources", mode], () =>
						ids.map((nextId, priority) => {
							const row = ordered.find((source) => source.id === nextId)!;
							return { ...row, priority };
						}),
					);
				}
				invalidateSources();
			});
		},
		[invalidateSources, mode, queryClient, runWithBusy, sources],
	);

	// Effects
	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled) return;
			setSearchAsks(readSearchAsks(settings));
			setAsksReady(true);
		});
		return (): void => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (searchParams.get("add") !== "1") return;
		setAddOpen(true);
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				params.delete("add");
				return params;
			},
			{ replace: true },
		);
	}, [searchParams, setSearchParams]);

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
					searchAsks={searchAsks}
					onSearchAsksChange={onSearchAsksChange}
					onOpenSource={setSheetId}
				/>
			</PageShell.Item>
			<AnimatePresence initial={false}>
				{showStart && (
					<StartGuide
						key="start"
						repoCount={repos.length}
						checked={everChecked}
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
					busyId={busyId}
					testNotes={testNotes}
					onAddRepository={() => setTab("repos")}
					onPasteFeed={openAdd}
					onOpenSource={setSheetId}
					onTestSource={onTestSource}
					onMoveSource={onMoveSource}
					onEnabledChange={onEnabledChange}
					onReposChanged={invalidateRepos}
				/>
			</PageShell.Item>
			<AddSourceDialog
				open={addOpen}
				mode={mode}
				onOpenChange={setAddOpen}
				onAdded={(): void => {
					invalidateSources();
					invalidateRepos();
				}}
			/>
			<SourceSheet
				source={sheetSource}
				busy={sheetSource !== null && busyId === sheetSource.id}
				testNote={sheetSource ? (testNotes[sheetSource.id] ?? null) : null}
				onOpenChange={(open: boolean): void => {
					if (!open) setSheetId(null);
				}}
				onTest={(): void => {
					if (sheetSource) onTestSource(sheetSource.id);
				}}
				onRemove={(): void => {
					if (sheetSource) onRemoveSource(sheetSource.id);
				}}
				onEnabledChange={(enabled: boolean): void => {
					if (sheetSource) onEnabledChange(sheetSource.id, enabled);
				}}
			/>
		</PageShell>
	);
}
