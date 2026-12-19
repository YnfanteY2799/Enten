import {
	DEMO_HITS,
	batchesFromKind,
	filtersFromParams,
	ipcMessage,
	kindFromBatches,
	libraryTitleKey,
	parseSort,
	parseSourceFilter,
	pushRecentSearch,
	readRecentSearches,
	selectedFileIndexes,
	writeFiltersToParams,
	type GetPhase,
	type SearchKind,
	type SearchPhase,
	type SearchSort,
} from "./utils/index.ts";
import { searchCancel, searchQuery, type SearchFilters, type SearchHit, type SearchResultsEvent } from "@/api/Search/index.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { safetyEvaluate, type SafetyReport } from "@/api/Safety/index.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { torrentAdd, torrentInspect, torrentList } from "@/api/Torrents/index.ts";
import SearchEmptySources from "./parts/SearchEmptySources.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import SearchFiltersBar from "./parts/SearchFiltersBar.tsx";
import SearchSourceChips from "./parts/SearchSourceChips.tsx";
import GetConfirmDialog from "./parts/GetConfirmDialog.tsx";
import SearchKindTabs from "./parts/SearchKindTabs.tsx";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import SearchResults from "./parts/SearchResults.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SearchHeader from "./parts/SearchHeader.tsx";
import { useQuery } from "@tanstack/react-query";
import SearchHero from "./parts/SearchHero.tsx";
import { listen } from "@tauri-apps/api/event";
import { useSearchParams } from "react-router";

type PendingGet = { hit: SearchHit; key: string; report: SafetyReport };

/**
 * Search: fan out to enabled sources, stream merged rows, Get → Safety → Downloads.
 *
 * Trap: results arrive on `enten:search-results` keyed by handle — ignore stale handles after a new query.
 *
 * @example
 * ```tsx
 * <Route path="/Search" element={<SearchPage />} />
 * ```
 */
export default function SearchPage(): ReactNode {
	// Refs
	const handleRef = useRef<string | null>(null);

	// Hooks — searchParams before state so URL can seed the first paint.
	const t = useT();
	const { mode } = useLayout();
	const [searchParams, setSearchParams] = useSearchParams();
	const { data: sources = [], isLoading: sourcesLoading } = useQuery(sourcesListOptions(mode));
	const { data: torrents = [] } = useQuery({
		queryKey: ["torrents", "library-keys", mode],
		queryFn: (): ReturnType<typeof torrentList> => torrentList(mode),
		enabled: isTauriRuntime(),
		staleTime: 60_000,
	});
	useAmbientFocus(null, "calm");

	// State
	const [query, setQuery] = useState<string>(() => searchParams.get("q")?.trim() ?? "");
	const [getBusy, setGetBusy] = useState<boolean>(false);
	const [phase, setPhase] = useState<SearchPhase>("idle");
	const [items, setItems] = useState<Array<SearchHit>>([]);
	const [sort, setSort] = useState<SearchSort>(() => parseSort(searchParams.get("sort")));
	const [filters, setFilters] = useState<SearchFilters>(() => filtersFromParams(searchParams));
	const [getError, setGetError] = useState<string | null>(null);
	const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
	const [pending, setPending] = useState<PendingGet | null>(null);
	const [searchError, setSearchError] = useState<string | null>(null);
	const [sourceFilter, setSourceFilter] = useState<Array<string>>(() => parseSourceFilter(searchParams.get("src")));
	const [getPhases, setGetPhases] = useState<Record<string, GetPhase>>({});
	const [recent, setRecent] = useState<Array<string>>([]);

	// Constants
	const hasSources = sources.length > 0;
	const searching = phase === "searching" || phase === "partial";
	const kind = kindFromBatches(filters.batches);
	// ponytail: library_list is M08 — torrent names stand in for "already on disk" until then.
	const libraryFirst = true;

	// Memoized Constants
	const sourceNames = useMemo<Record<string, string>>(() => {
		const map: Record<string, string> = {};
		for (const source of sources) {
			map[source.id] = source.name;
		}
		return map;
	}, [sources]);

	const libraryKeys = useMemo<Array<string>>(() => {
		const keys = new Set<string>();
		for (const torrent of torrents) {
			const key = libraryTitleKey(torrent.name, mode);
			if (key) keys.add(key);
		}
		return [...keys];
	}, [torrents, mode]);

	// Memoized Functions
	const applyResults = useEffectEvent((payload: SearchResultsEvent): void => {
		if (payload.handle !== handleRef.current) return;
		setItems(payload.items);
		if (payload.status === "partial") {
			setPhase("partial");
			return;
		}
		if (payload.status === "error") {
			setPhase("error");
			setSearchError(payload.errors?.[0]?.message ?? t("search.status.error"));
			return;
		}
		setPhase("done");
		setSearchError(null);
	});

	const autoRunFromUrl = useEffectEvent((): void => {
		if (phase !== "idle") return;
		const fromUrl = searchParams.get("q")?.trim() ?? "";
		if (fromUrl && query === fromUrl) void runSearch();
	});

	// Effects
	useEffect(() => {
		setRecent(readRecentSearches(mode));
	}, [mode]);

	useEffect(() => {
		if (!hasSources) return;
		autoRunFromUrl();
	}, [hasSources]);

	useEffect(() => {
		if (!isTauriRuntime()) return;
		let cancelled = false;
		let unlisten: (() => void) | undefined;
		void listen<SearchResultsEvent>("enten:search-results", (event) => {
			applyResults(event.payload);
		}).then((fn) => {
			if (cancelled) fn();
			else unlisten = fn;
		});
		return (): void => {
			cancelled = true;
			unlisten?.();
			const handle = handleRef.current;
			if (handle && handle !== "demo") void searchCancel(handle).catch(() => undefined);
		};
	}, []);

	// Functions
	function syncUrl(q: string, nextFilters: SearchFilters, nextSort: SearchSort, nextSources: ReadonlyArray<string>): void {
		setSearchParams(
			(prev) => {
				const params = new URLSearchParams(prev);
				if (q) params.set("q", q);
				else params.delete("q");
				writeFiltersToParams(params, nextFilters, nextSort, nextSources);
				return params;
			},
			{ replace: true },
		);
	}

	async function runSearch(overrideQuery?: string, nextFilters?: SearchFilters): Promise<void> {
		const q = (overrideQuery ?? query).trim();
		const activeFilters = nextFilters ?? filters;
		if (!q || !hasSources) return;

		if (overrideQuery !== undefined) setQuery(q);
		syncUrl(q, activeFilters, sort, sourceFilter);
		setRecent(pushRecentSearch(mode, q));

		const previous = handleRef.current;
		if (previous && isTauriRuntime()) {
			try {
				await searchCancel(previous);
			} catch {
				/* stale cancel is fine */
			}
		}

		setPhase("searching");
		setItems([]);
		setSearchError(null);
		setGetPhases({});

		if (!isTauriRuntime()) {
			handleRef.current = "demo";
			window.setTimeout(() => {
				if (handleRef.current !== "demo") return;
				setItems(DEMO_HITS);
				setPhase("done");
			}, 280);
			return;
		}

		try {
			const { handle } = await searchQuery(mode, q, activeFilters);
			handleRef.current = handle;
		} catch (cause) {
			handleRef.current = null;
			setPhase("error");
			setSearchError(ipcMessage(cause, t("search.status.error")));
		}
	}

	function changeQuery(value: string): void {
		setQuery(value);
	}

	function changeFilters(next: SearchFilters): void {
		setFilters(next);
		syncUrl(query.trim(), next, sort, sourceFilter);
		if (phase === "idle" || !query.trim() || !hasSources) return;
		void runSearch(undefined, next);
	}

	function changeSort(next: SearchSort): void {
		setSort(next);
		syncUrl(query.trim(), filters, next, sourceFilter);
	}

	function changeSourceFilter(next: Array<string>): void {
		setSourceFilter(next);
		syncUrl(query.trim(), filters, sort, next);
	}

	function changeKind(next: SearchKind): void {
		changeFilters({ ...filters, batches: batchesFromKind(next) });
	}

	function pickRecent(value: string): void {
		void runSearch(value);
	}

	async function startGet(hit: SearchHit, key: string): Promise<void> {
		if (!hit.magnet) {
			setGetPhases((prev) => ({ ...prev, [key]: "error" }));
			setSearchError(t("search.row.noMagnet"));
			return;
		}

		setGetPhases((prev) => ({ ...prev, [key]: "loading" }));
		setGetError(null);

		if (!isTauriRuntime()) {
			setGetPhases((prev) => ({ ...prev, [key]: "queued" }));
			return;
		}

		try {
			const metadata = await torrentInspect({ magnet: hit.magnet });
			const report = await safetyEvaluate(metadata, mode);
			const needsConfirm =
				report.blocked ||
				report.warnings.length > 0 ||
				report.files.some((file) => !file.selected || file.decision === "deselect" || file.decision === "block");
			if (needsConfirm) {
				setPending({ hit, key, report });
				setGetPhases((prev) => ({ ...prev, [key]: "confirm" }));
				return;
			}
			await torrentAdd({ magnet: hit.magnet, fileIndexes: selectedFileIndexes(report) });
			setGetPhases((prev) => ({ ...prev, [key]: "queued" }));
		} catch (cause) {
			setGetPhases((prev) => ({ ...prev, [key]: "error" }));
			setSearchError(ipcMessage(cause, t("search.get.error")));
		}
	}

	async function confirmGet(): Promise<void> {
		if (!pending) return;
		const { hit, key, report } = pending;
		if (report.blocked) return;

		setGetBusy(true);
		setGetError(null);
		try {
			if (!hit.magnet) throw new Error(t("search.row.noMagnet"));
			await torrentAdd({ magnet: hit.magnet, fileIndexes: selectedFileIndexes(report) });
			setGetPhases((prev) => ({ ...prev, [key]: "queued" }));
			setPending(null);
		} catch (cause) {
			setGetError(ipcMessage(cause, t("search.get.error")));
			setGetPhases((prev) => ({ ...prev, [key]: "error" }));
		} finally {
			setGetBusy(false);
		}
	}

	function closeConfirm(open: boolean): void {
		if (open) return;
		if (pending) {
			setGetPhases((prev) => ({ ...prev, [pending.key]: "idle" }));
		}
		setPending(null);
		setGetError(null);
	}

	return (
		<PageShell>
			<PageShell.Item>
				<SearchHeader mode={mode} />
			</PageShell.Item>
			<PageShell.Item>
				<SearchHero
					query={query}
					busy={searching}
					disabled={!hasSources && !sourcesLoading}
					recent={recent}
					onQueryChange={changeQuery}
					onSubmit={(): void => {
						void runSearch();
					}}
					onRecentPick={pickRecent}
				/>
			</PageShell.Item>
			<PageShell.Item>
				{!sourcesLoading && !hasSources ? (
					<SearchEmptySources />
				) : (
					<div className="flex flex-col gap-5">
						<div className="flex flex-col gap-3">
							<div className="flex flex-wrap items-center gap-3">
								<SearchKindTabs kind={kind} onChange={changeKind} />
								<SearchSourceChips sources={sources} selected={sourceFilter} onChange={changeSourceFilter} />
							</div>
							<SearchFiltersBar
								filters={filters}
								sort={sort}
								open={filtersOpen}
								onOpenChange={setFiltersOpen}
								onChange={changeFilters}
								onSortChange={changeSort}
							/>
						</div>
						<SearchResults
							mode={mode}
							phase={phase}
							items={items}
							sort={sort}
							sourceFilter={sourceFilter}
							sourceNames={sourceNames}
							libraryKeys={libraryKeys}
							libraryFirst={libraryFirst}
							error={searchError}
							getPhases={getPhases}
							onGet={(hit: SearchHit, key: string): void => {
								void startGet(hit, key);
							}}
						/>
					</div>
				)}
			</PageShell.Item>
			<GetConfirmDialog
				open={pending !== null}
				title={pending?.hit.title ?? ""}
				report={pending?.report ?? null}
				busy={getBusy}
				error={getError}
				onOpenChange={closeConfirm}
				onConfirm={(): void => {
					void confirmGet();
				}}
			/>
		</PageShell>
	);
}
