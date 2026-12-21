import { batchesFromKind, filtersFromParams, kindFromBatches, parseSort, parseSourceFilter, writeFiltersToParams, type SearchSort } from "./utils/index.ts";
import { useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import SearchEmptySources from "./parts/SearchEmptySources.tsx";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import SearchSourceChips from "./parts/SearchSourceChips.tsx";
import SearchFiltersBar from "./parts/SearchFiltersBar.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SearchKindTabs from "./parts/SearchKindTabs.tsx";
import useLibraryKeys from "./utils/useLibraryKeys.ts";
import SearchResults from "./parts/SearchResults.tsx";
import useSearchGet from "./utils/useSearchGet.ts";
import useSearchRun from "./utils/useSearchRun.ts";
import { useQuery } from "@tanstack/react-query";
import SearchHero from "./parts/SearchHero.tsx";

import type { SearchFilters } from "@/api/Search/index.ts";

/**
 * Search: fan out to enabled sources, stream merged rows, Get → Safety → Downloads.
 *
 * @example
 * ```tsx
 * <Route path="/Search" element={<SearchPage />} />
 * ```
 */
export default function SearchPage(): ReactNode {
	// Hooks — searchParams before state so URL can seed the first paint.
	const t = useT();
	const { mode } = useLayout();
	const search = useSearchRun(mode);
	const libraryKeys = useLibraryKeys(mode);
	const get = useSearchGet(mode, search.setError);
	const [searchParams, patchParams] = useUrlParams();
	const { data: sources = [], isLoading: sourcesLoading } = useQuery(sourcesListOptions(mode));
	useAmbientFocus(null, "calm");

	// State
	const [query, setQuery] = useState<string>(() => searchParams.get("q")?.trim() ?? "");
	const [sort, setSort] = useState<SearchSort>(() => parseSort(searchParams.get("sort")));
	const [filters, setFilters] = useState<SearchFilters>(() => filtersFromParams(searchParams));
	const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
	const [sourceFilter, setSourceFilter] = useState<Array<string>>(() => parseSourceFilter(searchParams.get("src")));

	// Constants
	const { phase } = search;
	const hasSources = sources.length > 0;

	// Memoized Constants
	const sourceNames = useMemo<Record<string, string>>(() => Object.fromEntries(sources.map((source) => [source.id, source.name])), [sources]);

	// Memoized Functions
	const autoRunFromUrl = useEffectEvent((): void => {
		if (phase !== "idle") return;
		const fromUrl = searchParams.get("q")?.trim() ?? "";
		if (fromUrl && query === fromUrl) runSearch(query, filters);
	});

	// Effects
	// A link with `?q=` searches on arrival, once the sources have loaded. No event marks that moment.
	// react-doctor-disable-next-line react-doctor/no-event-handler
	useEffect(() => {
		if (!hasSources) return;
		autoRunFromUrl();
	}, [hasSources]);

	// Functions
	function syncUrl(q: string, nextFilters: SearchFilters, nextSort: SearchSort, nextSources: ReadonlyArray<string>): void {
		patchParams((params) => {
			if (q) params.set("q", q);
			else params.delete("q");
			writeFiltersToParams(params, nextFilters, nextSort, nextSources);
		});
	}

	function runSearch(text: string, nextFilters: SearchFilters): void {
		const q = text.trim();
		if (!q || !hasSources) return;
		syncUrl(q, nextFilters, sort, sourceFilter);
		get.reset();
		void search.run(q, nextFilters);
	}

	function changeFilters(next: SearchFilters): void {
		setFilters(next);
		syncUrl(query.trim(), next, sort, sourceFilter);
		if (phase !== "idle") runSearch(query, next);
	}

	function changeSort(next: SearchSort): void {
		setSort(next);
		syncUrl(query.trim(), filters, next, sourceFilter);
	}

	function changeSourceFilter(next: Array<string>): void {
		setSourceFilter(next);
		syncUrl(query.trim(), filters, sort, next);
	}

	function pickRecent(value: string): void {
		setQuery(value);
		runSearch(value, filters);
	}

	return (
		<PageShell>
			<PageShell.Item>
				<PageHeader title={t("search.title")} mark="探" eyebrow={t(mode === "anime" ? "search.eyebrow.anime" : "search.eyebrow.manga")} />
			</PageShell.Item>
			<PageShell.Item>
				<SearchHero
					query={query}
					busy={phase === "searching" || phase === "partial"}
					disabled={!hasSources && !sourcesLoading}
					recent={search.recent}
					onQueryChange={setQuery}
					onSubmit={(): void => runSearch(query, filters)}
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
								<SearchKindTabs
									kind={kindFromBatches(filters.batches)}
									onChange={(next): void => changeFilters({ ...filters, batches: batchesFromKind(next) })}
								/>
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
							items={search.items}
							sort={sort}
							sourceFilter={sourceFilter}
							sourceNames={sourceNames}
							libraryKeys={libraryKeys}
							// ponytail: library_list is M08 — torrent names stand in for "already on disk" until then.
							libraryFirst
							error={search.error}
							getPhases={get.phases}
							onGet={(hit, key): void => void get.start(hit, key)}
						/>
					</div>
				)}
			</PageShell.Item>
			<GetConfirmDialog
				open={get.pending !== null}
				title={get.pending?.hit.title ?? ""}
				report={get.pending?.torrent.report ?? null}
				busy={get.busy}
				error={get.error}
				onOpenChange={(open): void => {
					if (!open) get.cancelPending();
				}}
				onConfirm={(): void => void get.confirm()}
			/>
		</PageShell>
	);
}
