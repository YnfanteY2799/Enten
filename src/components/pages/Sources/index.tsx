import {
	appendSparkHistory,
	ipcMessage,
	parseSourcesTab,
	readSearchAsks,
	softHealthFromCheck,
	sparkHeightFromCheck,
	summarize,
	toSourceEntry,
	type SearchAsks,
	type SourcesTab,
} from "./utils/index.ts";
import {
	reposListOptions,
	sourcesCheck,
	sourcesHealthOptions,
	sourcesListOptions,
	sourcesRemove,
	sourcesReorder,
	sourcesSetEnabled,
	type Source,
	type SourceCheckResult,
	type SourceHealthSnapshot,
} from "@/api/Sources/index.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { useSearchParams } from "react-router";
import { AnimatePresence } from "motion/react";
import { useCallback, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import PageShell from "@/components/ui/Shell/Page.tsx";
import AddSourceDialog from "./parts/AddSourceDialog.tsx";
import SourcesHeader from "./parts/SourcesHeader.tsx";
import SourcesHero from "./parts/SourcesHero.tsx";
import SourcesTabs from "./parts/SourcesTabs.tsx";
import SourceSheet from "./parts/SourceSheet.tsx";
import StartGuide from "./parts/StartGuide.tsx";

function checkNote(row: SourceCheckResult): string {
	if (row.ok) {
		const ms = row.latencyMs ?? 0;
		return `${ms} ms`;
	}
	return row.error?.trim() || "Did not answer";
}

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
	const [searchAsks, setSearchAsks] = useState<SearchAsks>("all");
	const [addOpen, setAddOpen] = useState<boolean>(false);
	const [sheetId, setSheetId] = useState<string | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [checkingIds, setCheckingIds] = useState<Array<string>>([]);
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
	const { data: healthRows = [] } = useQuery({
		...sourcesHealthOptions(mode),
		enabled: isTauriRuntime(),
	});
	useAmbientFocus(null, "calm");

	// Memoized Constants
	const summary = useMemo(() => summarize(sources.map(toSourceEntry)), [sources]);
	const entries = useMemo(() => sources.map(toSourceEntry), [sources]);
	const sheetSource = useMemo(() => sources.find((source) => source.id === sheetId) ?? null, [sources, sheetId]);
	const healthById = useMemo((): Record<string, ReadonlyArray<number>> => {
		const map: Record<string, ReadonlyArray<number>> = {};
		for (const row of healthRows as Array<SourceHealthSnapshot>) {
			map[row.id] = row.history;
		}
		return map;
	}, [healthRows]);
	const anyCheckedAt = useMemo(() => (healthRows as Array<SourceHealthSnapshot>).some((row) => row.checkedAt > 0), [healthRows]);

	// Constants
	const tab = parseSourcesTab(searchParams.get("tab"));
	const checking = checkingIds.length > 0;
	const checkedOnce = everChecked || anyCheckedAt;
	const showStart = !hintsHidden && (sources.length === 0 || repos.length === 0 || !checkedOnce);
	const lastCheck = !asksReady ? t("sources.hero.check.loading") : checkedOnce ? t("sources.hero.check.justNow") : t("sources.hero.check.never");

	// Memoized Functions
	const invalidateSources = useCallback((): void => {
		void queryClient.invalidateQueries({ queryKey: ["sources", mode] });
		void queryClient.invalidateQueries({ queryKey: ["sources-health", mode] });
	}, [queryClient, mode]);

	const invalidateRepos = useCallback((): void => {
		void queryClient.invalidateQueries({ queryKey: ["repos"] });
		void queryClient.invalidateQueries({ queryKey: ["sources-available", mode] });
	}, [queryClient, mode]);

	/** Patch note + spark + soft health as each `enten:source-health` arrives. */
	const applyLiveCheck = useEffectEvent((row: SourceCheckResult): void => {
		const height = sparkHeightFromCheck(row.ok, row.latencyMs);
		const health = softHealthFromCheck(row.ok, row.latencyMs);
		const checkedAt = Math.floor(Date.now() / 1000);

		setEverChecked(true);
		setTestNotes((prev) => ({ ...prev, [row.id]: checkNote(row) }));
		setCheckingIds((prev) => prev.filter((id) => id !== row.id));

		queryClient.setQueryData<Array<SourceHealthSnapshot>>(["sources-health", mode], (prev) => {
			const rows = prev ?? [];
			const existing = rows.find((snap) => snap.id === row.id);
			const checkCount = Math.min(24, (existing?.checkCount ?? 0) + 1);
			const answeredBefore = Math.round(((existing?.answeredPct ?? 0) * (existing?.checkCount ?? 0)) / 100);
			const answered = answeredBefore + (row.ok ? 1 : 0);
			const next: SourceHealthSnapshot = {
				id: row.id,
				history: appendSparkHistory(existing?.history, height),
				lastError: row.ok ? null : (row.error ?? existing?.lastError ?? null),
				checkedAt,
				checkCount,
				answeredPct: checkCount === 0 ? 0 : Math.round((answered * 100) / checkCount),
				medianMs: row.ok ? (row.latencyMs ?? existing?.medianMs ?? null) : (existing?.medianMs ?? null),
				lastLatencyMs: row.ok ? (row.latencyMs ?? null) : null,
				lastOk: row.ok,
			};
			if (!existing) return [...rows, next];
			return rows.map((snap) => (snap.id === row.id ? next : snap));
		});

		queryClient.setQueryData<Array<Source>>(["sources", mode], (prev) => (prev ?? []).map((source) => (source.id === row.id ? { ...source, health } : source)));
	});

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
					await sourcesCheck([id]);
					invalidateSources();
				} catch (cause) {
					setCheckingIds((prev) => prev.filter((busy) => busy !== id));
					setTestNotes((prev) => ({ ...prev, [id]: ipcMessage(cause, "Check failed") }));
				}
			});
		},
		[invalidateSources, runWithBusy],
	);

	const onCheckAll = useCallback((): void => {
		if (checkingIds.length > 0) return;
		const ids = sources.filter((source) => source.enabled).map((source) => source.id);
		if (ids.length === 0) return;
		setCheckingIds(ids);
		void (async () => {
			try {
				await sourcesCheck([]);
				invalidateSources();
			} catch (cause) {
				setTestNotes((prev) => ({ ...prev, "*": ipcMessage(cause, "Check all failed") }));
			} finally {
				setCheckingIds([]);
			}
		})();
	}, [checkingIds.length, invalidateSources, sources]);

	const onBulkEnable = useCallback(
		(ids: ReadonlyArray<string>, enabled: boolean): void => {
			void (async () => {
				for (const id of ids) {
					try {
						await sourcesSetEnabled(id, enabled);
					} catch {
						/* keep going */
					}
				}
				invalidateSources();
			})();
		},
		[invalidateSources],
	);

	const onBulkCheck = useCallback(
		(ids: ReadonlyArray<string>): void => {
			if (ids.length === 0 || checkingIds.length > 0) return;
			setCheckingIds([...ids]);
			void (async () => {
				try {
					await sourcesCheck([...ids]);
					invalidateSources();
				} catch (cause) {
					setTestNotes((prev) => ({ ...prev, "*": ipcMessage(cause, "Check failed") }));
				} finally {
					setCheckingIds([]);
				}
			})();
		},
		[checkingIds.length, invalidateSources],
	);

	const onBulkRemove = useCallback(
		(ids: ReadonlyArray<string>): void => {
			void (async () => {
				for (const id of ids) {
					try {
						await sourcesRemove(id);
						if (sheetId === id) setSheetId(null);
					} catch {
						/* keep going */
					}
				}
				invalidateSources();
			})();
		},
		[invalidateSources, sheetId],
	);

	const applyOrder = useCallback(
		async (ids: ReadonlyArray<string>): Promise<void> => {
			await sourcesReorder(mode, [...ids]);
			invalidateSources();
		},
		[invalidateSources, mode],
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
				await applyOrder(ids);
			});
		},
		[applyOrder, runWithBusy, sources],
	);

	const onReorderSources = useCallback(
		(ids: ReadonlyArray<string>): void => {
			void applyOrder(ids);
		},
		[applyOrder],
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
		if (!isTauriRuntime()) return;
		let cancelled = false;
		let unlisten: (() => void) | undefined;
		void listen<SourceCheckResult>("enten:source-health", (event) => {
			applyLiveCheck(event.payload);
		}).then((fn) => {
			if (cancelled) fn();
			else unlisten = fn;
		});
		return (): void => {
			cancelled = true;
			unlisten?.();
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
					checking={checking}
					onCheckAll={onCheckAll}
					onSearchAsksChange={onSearchAsksChange}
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
					busyId={busyId}
					checkingIds={checkingIds}
					healthById={healthById}
					testNotes={testNotes}
					onAddRepository={() => setTab("repos")}
					onPasteFeed={openAdd}
					onOpenSource={setSheetId}
					onTestSource={onTestSource}
					onMoveSource={onMoveSource}
					onReorderSources={onReorderSources}
					onEnabledChange={onEnabledChange}
					onBulkEnable={onBulkEnable}
					onBulkCheck={onBulkCheck}
					onBulkRemove={onBulkRemove}
					onReposChanged={invalidateRepos}
					onSourcesChanged={invalidateSources}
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
				key={sheetSource?.id ?? "closed"}
				source={sheetSource}
				busy={(sheetSource !== null && checkingIds.includes(sheetSource.id)) || (sheetSource !== null && busyId === sheetSource.id)}
				health={sheetSource ? ((healthRows as Array<SourceHealthSnapshot>).find((row) => row.id === sheetSource.id) ?? null) : null}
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
				onPrefsSaved={invalidateSources}
			/>
		</PageShell>
	);
}
