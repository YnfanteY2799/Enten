import {
	filtersFromParams,
	libraryMatches,
	parseSort,
	parseSourceFilter,
	sameSavedFilters,
	summarizeReleases,
	writeFiltersToParams,
	type SearchSort,
} from "./utils/index.ts";
import { savedSearchesAdd, savedSearchesOptions, savedSearchesRemove, seriesByGenreOptions, seriesMatchOptions } from "@/api/Search/index.ts";
import type { SavedSearch, SavedSearchFilters } from "@/api/Search/index.ts";
import { useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { sourcesHealthOptions, sourcesListOptions } from "@/api/Sources/index.ts";
import SearchEmptySources from "./parts/SearchEmptySources.tsx";
import SeriesMatchBanner from "./parts/SeriesMatchBanner.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import useParsedTitles from "./utils/useParsedTitles.ts";
import SavedSearches from "./parts/SavedSearches.tsx";
import FreshReleases from "./parts/FreshReleases.tsx";
import PresenceShield from "./parts/PresenceShield.tsx";
import WanderByGenre from "./parts/WanderByGenre.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import NothingFound from "./parts/NothingFound.tsx";
import AlsoAsked from "./parts/AlsoAsked.tsx";
import SearchFailed from "./parts/SearchFailed.tsx";
import useLibraryKeys from "./utils/useLibraryKeys.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import InYourLibrary from "./parts/InYourLibrary.tsx";
import SearchResults from "./parts/SearchResults.tsx";
import PlanToWatch from "./parts/PlanToWatch.tsx";
import SourceRulesNote from "./parts/SourceRulesNote.tsx";
import SourceAnswers from "./parts/SourceAnswers.tsx";
import useSourceAnswers from "./utils/useSourceAnswers.ts";
import useSearchGet from "./utils/useSearchGet.ts";
import useSearchRun from "./utils/useSearchRun.ts";
import { mergeLeftOut, splitLeftOut } from "./utils/leftOut.ts";
import usePasted from "./utils/usePasted.ts";
import SearchHero from "./parts/SearchHero.tsx";
import FoldBox from "./parts/FoldBox.tsx";
import { FOLD, STATE_VARIANTS } from "./utils/motion.ts";
import { recallChoices, recallSearch, rememberChoices } from "./utils/searchMemory.ts";
import { readIds, writeIds } from "@/utils/functions/flags.ts";

import type { SearchFilters } from "@/api/Search/index.ts";
import type { Source } from "@/api/Sources/index.ts";
import type { Mode } from "@/types/common.ts";

const EMPTY_FILTERS: SearchFilters = {};
const NO_RECENT: ReadonlyArray<string> = [];
const BANNER_LEAVES = { duration: 0.25 } as const;
const SOURCES_SWAP = { duration: 0.18 } as const;

/** Filters that differ from the defaults, for *Reset (n)* (D-76). */
function countActive(filters: SearchFilters, sort: SearchSort, sources: ReadonlyArray<string>): number {
	return [
		Boolean(filters.resolution),
		Boolean(filters.group?.trim()),
		filters.trustedOnly === true,
		(filters.minSeeders ?? 0) > 0,
		filters.batches === true || filters.batches === false,
		Boolean(filters.audio),
		Boolean(filters.subs),
		(filters.exclude ?? []).length > 0,
		sort !== "seeders",
		sources.length > 0,
	].filter(Boolean).length;
}

/** The picked sources Search can ask in this mode, by id. Empty = all. */
function askable(ids: ReadonlyArray<string>, sources: ReadonlyArray<Source>): Array<string> {
	return ids.filter((id) => sources.some((source) => source.id === id && source.enabled));
}

type SearchScreenProps = { mode: Mode; onModeChange: (mode: Mode) => void };

/**
 * Search in its two states (RC-20, F176). Open: the hero, then saved searches, *Fresh from your sources* and, under both columns,
 * *Wander by genre*. Searching: the hero as a living bar over the series match
 * and the grouped releases. Both take the main column, 70% of the width: *Fresh from your sources* before a search, the results after.
 * The other 30% (never under 22rem) holds how each source answers and Plan to Watch, each folding from its title; when the page itself is
 * under 68rem wide (the window, less the sidebar), that column goes under the page.
 *
 * Coming back: a finished search is kept for the session, with its page, open row, scroll and focus. Search opened again with the same
 * words, or with none (the sidebar), shows it as it was left instead of asking the sources again.
 *
 * Sources: the ones picked are the only ones asked (`onlySources`), so nobody waits for the others. The choice is kept on this device, one
 * for anime and one for manga; a link's own `src` goes before it. Picking sources that already answered only narrows the rows.
 *
 * The change between the two is one move: the hero folds on its curve while what is under it steps out, and the other state comes in once
 * the hero has room for it, so the page never shows both at once.
 */
function SearchScreen({ mode, onModeChange }: SearchScreenProps): ReactNode {
	// Hooks — searchParams before state so URL can seed the first paint.
	const t = useT();
	const client = useQueryClient();
	const reduced = Boolean(useReducedMotion());
	const [searchParams, patchParams] = useUrlParams();
	// Read once, on arrival: the search kept from the last visit, and whether the URL came without words (then it brings its own).
	const [arrival] = useState(() => {
		const fromUrl = searchParams.get("q")?.trim() ?? "";
		const picks = searchParams.has("src") ? parseSourceFilter(searchParams.get("src")) : readIds(`enten.search.sources.${mode}`);
		const kept = recallSearch(mode, fromUrl, filtersFromParams(searchParams), picks);
		return { kept, picks, bare: kept !== null && fromUrl === "", choices: recallChoices(mode) };
	});
	const { kept } = arrival;
	const search = useSearchRun(mode, kept);
	const { items: library, keys: libraryKeys } = useLibraryKeys(mode);
	const { value: prefs } = useSettingsSlice("search");
	const get = useSearchGet(mode);
	const { data: sources = [], isLoading: sourcesLoading } = useQuery(sourcesListOptions(mode));
	const { data: health = [] } = useQuery(sourcesHealthOptions(mode));
	useAmbientFocus(null, "calm");

	// State
	const [query, setQuery] = useState<string>(() => kept?.query ?? searchParams.get("q")?.trim() ?? "");
	const [sort, setSort] = useState<SearchSort>(() => (arrival.bare && arrival.choices ? arrival.choices.sort : parseSort(searchParams.get("sort"))));
	const [filters, setFilters] = useState<SearchFilters>(() => (arrival.bare && kept ? kept.filters : filtersFromParams(searchParams)));
	const [sourceFilter, setSourceFilter] = useState<Array<string>>(() => (arrival.bare && arrival.choices ? arrival.choices.sources : arrival.picks));

	// Hooks
	const paste = usePasted(mode, query, clearQuery);

	// Constants
	const { phase } = search;
	const hasSources = sources.length > 0;
	const searching = phase !== "idle";
	const searchedQuery = searching ? (searchParams.get("q")?.trim() ?? "") : "";
	const desktop = isTauriRuntime();
	const savedOptions = savedSearchesOptions(mode);

	// Memoized Constants
	const sourceNames = useMemo<Record<string, string>>(() => Object.fromEntries(sources.map((source) => [source.id, source.name])), [sources]);
	// Ids of the other mode (a link), or of a source that is off or gone: Search cannot ask them, so they pick nothing.
	const shownSources = useMemo(() => askable(sourceFilter, sources), [sourceFilter, sources]);
	const parsedByKey = useParsedTitles(search.items, mode);
	const releases = useMemo(() => summarizeReleases(search.items, parsedByKey, shownSources), [search.items, parsedByKey, shownSources]);
	const owned = useMemo(() => new Set(library.map(seriesKey)), [library]);
	const mine = useMemo(() => libraryMatches(library, searchedQuery), [library, searchedQuery]);
	const answers = useSourceAnswers({ sources, health, answers: search.answers, startedAt: search.startedAt, items: search.items });

	// Constants
	const activeFilters = countActive(filters, sort, shownSources);
	const askedIds = new Set(shownSources);

	// Queries
	const { data: match = null } = useQuery({ ...seriesMatchOptions(mode, searchedQuery), enabled: desktop && searchedQuery !== "" });
	const { data: saved = [] } = useQuery({ ...savedOptions, enabled: desktop });
	// The same shelves *Wander by genre* reads: Plan to Watch offers to go there only when that section is on the page.
	const { data: shelves = [] } = useQuery({ ...seriesByGenreOptions(mode), enabled: desktop });
	const canBrowse = !searching && shelves.some((shelf) => shelf.series.length > 0);
	// *Save search* keeps the words in the box with the filters on screen (D-76 b), searched or not yet. Filters alone are not a search to
	// keep: with no words there is no Save. One saved search per words: saving them with other filters updates it.
	const saveQuery = paste.pasted === null ? query.trim() || searchedQuery : searchedQuery;
	const saveFilters: SavedSearchFilters = { ...filters, sort, sources: shownSources.length > 0 ? shownSources : undefined };
	const savedEntry = saved.find((entry) => entry.query === saveQuery) ?? null;
	const savedChanged = savedEntry !== null && !sameSavedFilters(savedEntry.filters, saveFilters);

	// Mutations
	const saveToggle = useMutation({
		mutationFn: () => (savedEntry && !savedChanged ? savedSearchesRemove(mode, savedEntry.id) : savedSearchesAdd(mode, saveQuery, saveFilters)),
		onSuccess: (next) => client.setQueryData(savedOptions.queryKey, next),
	});

	// Memoized Functions
	const restoreUrl = useEffectEvent((): void => {
		if (arrival.bare && kept) syncUrl(kept.query, filters, sort, sourceFilter);
	});

	const autoRunFromUrl = useEffectEvent((): void => {
		if (phase !== "idle") return;
		const fromUrl = searchParams.get("q")?.trim() ?? "";
		if (fromUrl && query === fromUrl) submit(false);
	});

	// Effects
	// Search opened without words shows the kept search, so the URL says what is on screen (and Back / reload keep it).
	useEffect(() => {
		restoreUrl();
	}, []);

	useEffect(() => {
		rememberChoices(mode, { sort, sources: sourceFilter });
	}, [mode, sort, sourceFilter]);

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

	function runSearch(text: string, nextFilters: SearchFilters, nextSort: SearchSort = sort, nextSources: ReadonlyArray<string> = sourceFilter): void {
		const q = text.trim();
		if (!q || !hasSources) return;
		syncUrl(q, nextFilters, nextSort, nextSources);
		get.reset();
		void search.run(q, nextFilters, askable(nextSources, sources));
	}

	/** Enter, or the button of the box. `-720p` among the words becomes a chip, and a link is not searched. */
	function submit(byUser = true): void {
		if (paste.pasted !== null) {
			// A link that came with the address waits for a press, as every other.
			if (byUser) paste.act();
			return;
		}
		const { words, leftOut } = splitLeftOut(query);
		const next: SearchFilters = {
			...filters,
			exclude: leftOut.length > 0 ? mergeLeftOut(filters.exclude, leftOut) : filters.exclude,
			// Asking only the typed words was meant for those words.
			exact: byUser && words.trim() !== searchedQuery ? null : filters.exact,
		};
		setQuery(words);
		setFilters(next);
		if (words.trim()) runSearch(words, next);
		else syncUrl("", next, sort, sourceFilter);
	}

	/** What the page searches now: not a link somebody just pasted. */
	function currentWords(): string {
		return paste.pasted === null ? query : searchedQuery;
	}

	function changeFilters(next: SearchFilters): void {
		setFilters(next);
		syncUrl(currentWords().trim(), next, sort, sourceFilter);
		if (searching) runSearch(currentWords(), next);
	}

	/** Searches the sources for the series of a link, in the mode it is of. */
	function searchPasted(): void {
		if (paste.pasted?.kind !== "series" || paste.pasted.name === null) return;
		const { name, mode: there } = paste.pasted;
		if (there === mode) {
			pickRecent(name);
			return;
		}
		patchParams((params) => {
			params.set("q", name);
			params.delete("src");
		});
		onModeChange(there);
	}

	function changeSort(next: SearchSort): void {
		setSort(next);
		syncUrl(currentWords().trim(), filters, next, sourceFilter);
	}

	function changeSourceFilter(next: Array<string>): void {
		const words = currentWords().trim() || searchedQuery;
		setSourceFilter(next);
		writeIds(`enten.search.sources.${mode}`, next);
		syncUrl(words, filters, sort, next);
		if (searching && !search.covers(next)) runSearch(words, filters, sort, next);
	}

	function resetFilters(): void {
		setFilters(EMPTY_FILTERS);
		setSort("seeders");
		setSourceFilter([]);
		writeIds(`enten.search.sources.${mode}`, []);
		if (searching) runSearch(currentWords(), EMPTY_FILTERS, "seeders", []);
		else syncUrl(currentWords().trim(), EMPTY_FILTERS, "seeders", []);
	}

	/** To *Wander by genre*, with the keyboard on its chosen genre. */
	function browseGenres(): void {
		document.getElementById("wander-by-genre")?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
		document.querySelector<HTMLElement>('[aria-labelledby="wander-by-genre"] [aria-selected="true"]')?.focus({ preventScroll: true });
	}

	function clearQuery(): void {
		setQuery("");
		syncUrl("", filters, sort, sourceFilter);
		get.reset();
		search.reset();
	}

	function pickRecent(value: string): void {
		setQuery(value);
		runSearch(value, filters);
	}

	function runSaved(entry: SavedSearch): void {
		const { sort: savedSort, sources: savedSources, ...savedFilters } = entry.filters;
		const nextSort = parseSort(savedSort ?? null);
		const nextSources = savedSources ?? [];
		setQuery(entry.query);
		setFilters(savedFilters);
		setSort(nextSort);
		setSourceFilter(nextSources);
		runSearch(entry.query, savedFilters, nextSort, nextSources);
	}

	function lookInOtherMode(): void {
		// Source ids belong to one mode; the query and the filters carry over.
		patchParams((params) => params.delete("src"));
		onModeChange(mode === "anime" ? "manga" : "anime");
	}

	return (
		<PageShell>
			<PageShell.Item>
				<PageHeader title={t("search.title")} mark="探" eyebrow={t(mode === "anime" ? "search.eyebrow.anime" : "search.eyebrow.manga")} />
			</PageShell.Item>
			<PageShell.Item>
				<SearchHero
					mode={mode}
					query={query}
					busy={phase === "searching" || phase === "partial"}
					isNew={query.trim() !== "" && query.trim() !== search.words}
					disabled={!hasSources && !sourcesLoading}
					compact={searching}
					sources={sources}
					filters={filters}
					sort={sort}
					sourceFilter={shownSources}
					recent={prefs.recent ? search.recent : NO_RECENT}
					answers={search.answers}
					items={search.items}
					activeFilters={activeFilters}
					save={
						desktop && saveQuery !== ""
							? { saved: savedEntry !== null, changed: savedChanged, busy: saveToggle.isPending, onToggle: (): void => saveToggle.mutate() }
							: undefined
					}
					onQueryChange={setQuery}
					onSubmit={submit}
					paste={paste}
					onSearchPasted={searchPasted}
					onClear={clearQuery}
					onFiltersChange={changeFilters}
					onResetFilters={resetFilters}
					onSortChange={changeSort}
					onSourcesChange={changeSourceFilter}
					onRecentPick={pickRecent}
					onRecentForget={search.forgetRecent}
					onRecentClear={search.clearRecent}
				/>
			</PageShell.Item>
			<PageShell.Item>
				{/* The sources can turn out to be none after the page is up: it fades before the empty state takes its place. */}
				<AnimatePresence mode="wait" initial={false}>
					{!sourcesLoading && !hasSources ? (
						<m.div
							key="no-sources"
							initial={reduced ? false : { opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={reduced ? undefined : { opacity: 0 }}
							transition={SOURCES_SWAP}
						>
							<SearchEmptySources />
						</m.div>
					) : (
						<m.div
							key="page"
							initial={reduced ? false : { opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={reduced ? undefined : { opacity: 0 }}
							transition={SOURCES_SWAP}
						>
							{/* The side column stays put in both states, so the chart keeps drawing while the open page gives way to the results.
							    The columns split on the page's own width, not the window's: with the sidebar open, a 1280 px window left the results
							    about 570 px and cut every release name. */}
							<div className="@container">
								<div className="grid items-start gap-x-8 @min-[68rem]:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]">
									{/* What arrives above the results unfolds (the banner, a group), so nothing below it jumps. The list itself grows
							    freely: easing the whole height clipped the rows as they streamed in. */}
									<AnimatePresence initial={false}>
										{searching && match !== null && (
											<FoldBox
												key={`${mode}:${searchedQuery}`}
												leave={BANNER_LEAVES}
												transition={FOLD}
												className="overflow-clip [overflow-clip-margin:16px] @min-[68rem]:col-span-2"
											>
												<div className="pb-8">
													<SeriesMatchBanner
														mode={mode}
														query={searchedQuery}
														match={match}
														releases={releases}
														owned={owned}
														settling={phase !== "done" && phase !== "error"}
														openPick={searchParams.get("pick") === "1"}
													/>
												</div>
											</FoldBox>
										)}
									</AnimatePresence>
									<AnimatePresence mode="wait" initial={false}>
										<m.div
											key={searching ? "results" : "open"}
											variants={STATE_VARIANTS}
											initial={reduced ? false : "hidden"}
											animate="shown"
											exit={reduced ? undefined : "gone"}
											className="min-w-0"
										>
											{/* Shielded: something mounting in the leaving state (Fresh answering mid-switch) must not hold the next one back. */}
											<PresenceShield>
												{searching ? (
													<>
														{prefs.libraryFirst && <InYourLibrary items={mine} />}
														<SearchResults
															key={search.startedAt ?? 0}
															runId={search.startedAt ?? 0}
															resumed={kept !== null && search.startedAt === kept.startedAt}
															query={searchedQuery}
															mode={mode}
															phase={phase}
															items={search.items}
															sort={sort}
															sourceFilter={shownSources}
															sourceNames={sourceNames}
															libraryKeys={libraryKeys}
															parsedByKey={parsedByKey}
															libraryFirst={prefs.libraryFirst}
															error={search.error}
															getPhases={get.phases}
															getErrors={get.errors}
															getNotes={get.notes}
															onGet={(hit, key): void => void get.start(hit, key)}
															also={search.also}
															note={
																<>
																	<AlsoAsked
																		also={search.also}
																		exact={filters.exact === true}
																		onExactChange={(exact): void => changeFilters({ ...filters, exact: exact ? true : null })}
																	/>
																	<SourceRulesNote sources={shownSources.length > 0 ? sources.filter((source) => askedIds.has(source.id)) : sources} />
																</>
															}
															failed={<SearchFailed onRetry={(): void => runSearch(searchedQuery, filters)} />}
															empty={
																<NothingFound
																	mode={mode}
																	query={searchedQuery}
																	filtered={activeFilters > 0}
																	onLookInOther={lookInOtherMode}
																	onResetFilters={resetFilters}
																	onAskAll={shownSources.length > 0 ? (): void => changeSourceFilter([]) : undefined}
																	onClear={clearQuery}
																/>
															}
														/>
													</>
												) : (
													// Level with the side card's title (its border and padding), so the two columns' titles read as one line.
													<div className="flex flex-col gap-10 @min-[68rem]:pt-[21px]">
														<SavedSearches mode={mode} sourceNames={sourceNames} onRun={runSaved} />
														<FreshReleases
															mode={mode}
															sourceNames={sourceNames}
															filters={filters}
															sourceFilter={shownSources}
															ready={!sourcesLoading}
															libraryKeys={libraryKeys}
															getPhases={get.phases}
															getErrors={get.errors}
															getNotes={get.notes}
															onGet={(hit, key): void => void get.start(hit, key)}
														/>
													</div>
												)}
											</PresenceShield>
										</m.div>
									</AnimatePresence>
									{/* Under the page, the two cards sit side by side once there is room for both. */}
									<aside className="grid items-start gap-4 @max-[68rem]:pt-8 @min-[44rem]:@max-[68rem]:grid-cols-2 @min-[68rem]:sticky @min-[68rem]:top-6">
										<SourceAnswers view={answers} />
										{prefs.showPlanList && <PlanToWatch mode={mode} compact={searching} onFind={pickRecent} onBrowse={canBrowse ? browseGenres : undefined} />}
									</aside>
								</div>
							</div>
							{/* The genre tiles want the page's whole width, so they sit under both columns, on the open page only. Outside the grid, so
						    the sticky column stops above them instead of sliding over them. */}
							<AnimatePresence initial={false}>
								{!searching && (
									<m.div
										key="wander"
										variants={STATE_VARIANTS}
										initial={reduced ? false : "hidden"}
										animate="shown"
										exit={reduced ? undefined : "gone"}
										className="pt-12"
									>
										<PresenceShield>
											<WanderByGenre mode={mode} onPick={pickRecent} />
										</PresenceShield>
									</m.div>
								)}
							</AnimatePresence>
						</m.div>
					)}
				</AnimatePresence>
			</PageShell.Item>
			<GetConfirmDialog
				title={get.pending?.hit.title}
				pending={get.pending?.torrent ?? null}
				busy={get.busy}
				error={get.error}
				onConfirm={get.confirm}
				onCancel={get.cancelPending}
			/>
			<GetConfirmDialog
				title={paste.pasted?.name ?? undefined}
				pending={paste.torrent.pending}
				busy={paste.torrent.busy}
				error={paste.torrent.confirmError}
				onConfirm={paste.confirm}
				onCancel={paste.torrent.cancelPending}
			/>
		</PageShell>
	);
}

/**
 * Search: fan out to enabled sources, stream merged rows, match the series, Get → Safety → Downloads.
 *
 * Why the remount on a mode switch: anime and manga never share a search, its sources or its answers (D-01). A fresh screen per mode
 * keeps the query in the URL and runs it again against the other mode's sources.
 *
 * @example
 * ```tsx
 * <Route path="/Search" element={<SearchPage />} />
 * ```
 */
export default function SearchPage(): ReactNode {
	// Hooks
	const { mode, setMode } = useLayout();

	return <SearchScreen key={mode} mode={mode} onModeChange={setMode} />;
}
