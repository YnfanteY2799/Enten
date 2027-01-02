import { summarizeReleases, type SearchSort } from "./utils/index.ts";
import { seriesByGenreOptions, seriesMatchOptions, type SearchFilters, type SeriesMatch } from "@/api/Search/index.ts";
import { useMemo, useState, type ReactNode, type ComponentProps } from "react";
import { flushSync } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import GetConfirmDialog from "@/components/ui/safety/GetConfirmDialog.tsx";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { sourcesHealthOptions, sourcesListOptions } from "@/api/Sources/index.ts";
import SearchEmptySources from "./parts/SearchEmptySources.tsx";
import SeriesMatchBanner from "./parts/SeriesMatchBanner.tsx";
import PageHeader from "@/components/ui/Shell/PageHeader.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { readFlag, writeFlag } from "@/utils/functions/flags.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import useParsedTitles from "./utils/useParsedTitles.ts";
import SavedSearches from "./parts/SavedSearches.tsx";
import FreshReleases from "./parts/FreshReleases.tsx";
import WanderByGenre from "./parts/WanderByGenre.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useLibraryKeys from "./utils/useLibraryKeys.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import PlanToWatch from "./parts/PlanToWatch.tsx";
import SourceAnswers from "./parts/SourceAnswers.tsx";
import useSourceAnswers from "./utils/useSourceAnswers.ts";
import useSearchForm from "./utils/useSearchForm.ts";
import FoldBox from "./parts/FoldBox.tsx";
import { FOLD } from "./utils/motion.ts";
import SearchTop from "./parts/SearchTop.tsx";
import StateSwap from "./parts/StateSwap.tsx";
import GlideHeight from "./parts/GlideHeight.tsx";
import Fold from "./parts/Fold.tsx";
import SearchFound from "./parts/SearchFound.tsx";

import type { Mode } from "@/types/common.ts";

const SOURCES_SWAP = { duration: 0.18 } as const;

/** *Wander by genre* is folded. Kept on this device, one for anime and manga. */
const GENRES_FOLDED_KEY = "enten.search.folded.genres";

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

/** The page, or that there is no source to ask. */
function SourcesFade({ children }: { children: ReactNode }): ReactNode {
	// Hooks
	const reduced = Boolean(useReducedMotion());

	return (
		<m.div initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={reduced ? undefined : { opacity: 0 }} transition={SOURCES_SWAP}>
			{children}
		</m.div>
	);
}

/** The series the words name. It unfolds once it is known, and folds away with the search. */
function FoundSeries({ match, ...rest }: Omit<ComponentProps<typeof SeriesMatchBanner>, "match"> & { match: SeriesMatch | null }): ReactNode {
	return (
		<AnimatePresence initial={false}>
			{match !== null && (
				<FoldBox
					key={`${rest.mode}:${rest.query}`}
					leave={FOLD}
					transition={FOLD}
					className="overflow-clip [overflow-clip-margin:16px] @min-[68rem]:col-span-2"
				>
					<div className="pb-8">
						<SeriesMatchBanner match={match} {...rest} />
					</div>
				</FoldBox>
			)}
		</AnimatePresence>
	);
}

/** What the Safety Check asks before a Get, and before a link that was pasted. */
function SearchDialogs({ get, paste }: Pick<ReturnType<typeof useSearchForm>, "get" | "paste">): ReactNode {
	return (
		<>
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
		</>
	);
}

type GenresFold = ComponentProps<typeof WanderByGenre>["fold"];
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
 *
 * Nothing on the page jumps when its size changes: what comes or goes folds (`Fold`), and what stays glides to its new height (`GlideHeight`).
 */
function SearchScreen({ mode, onModeChange }: SearchScreenProps): ReactNode {
	// State
	const [genresFold, setGenresFold] = useState<GenresFold>(() => (readFlag(GENRES_FOLDED_KEY) ? "folded" : "open"));

	// Hooks
	const t = useT();
	const reduced = Boolean(useReducedMotion());
	const [searchParams] = useUrlParams();
	const { items: library, keys: libraryKeys } = useLibraryKeys(mode);
	const { value: prefs } = useSettingsSlice("search");
	const { data: sources = [], isLoading: sourcesLoading } = useQuery(sourcesListOptions(mode));
	const { data: health = [] } = useQuery(sourcesHealthOptions(mode));
	const form = useSearchForm({ mode, sources, onModeChange });
	const { sort, filters, shownSources, searching, searchedQuery, search, get, paste, pickRecent } = form;
	useAmbientFocus(null, "calm");

	// Constants
	const { phase } = search;
	const hasSources = sources.length > 0;
	const desktop = isTauriRuntime();

	// Memoized Constants
	const sourceNames = useMemo<Record<string, string>>(() => Object.fromEntries(sources.map((source) => [source.id, source.name])), [sources]);
	const parsedByKey = useParsedTitles(search.items, mode);
	const releases = useMemo(() => summarizeReleases(search.items, parsedByKey, shownSources), [search.items, parsedByKey, shownSources]);
	const owned = useMemo(() => new Map(library.map((item) => [seriesKey(item), item])), [library]);
	const answers = useSourceAnswers({ sources, health, answers: search.answers, startedAt: search.startedAt, items: search.items });

	// Constants
	const activeFilters = countActive(filters, sort, shownSources);

	// Queries
	const { data: match = null } = useQuery({ ...seriesMatchOptions(mode, searchedQuery), enabled: desktop && searchedQuery !== "" });
	// The same shelves *Wander by genre* reads: Plan to Watch offers to go there only when that section is on the page.
	const { data: shelves = [] } = useQuery({ ...seriesByGenreOptions(mode), enabled: desktop });
	const browse = !searching && shelves.some((shelf) => shelf.series.length > 0) ? browseGenres : undefined;

	// Functions
	function foldGenres(next: GenresFold): void {
		setGenresFold(next);
		writeFlag(GENRES_FOLDED_KEY, next === "folded");
	}

	/** To *Wander by genre*, with the keyboard on its chosen genre. Folded, it opens first, so there is a genre to go to. */
	function browseGenres(): void {
		if (genresFold === "folded") flushSync(() => foldGenres("jumped"));
		document.getElementById("wander-by-genre")?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
		document.querySelector<HTMLElement>('[aria-labelledby="wander-by-genre"] [aria-selected="true"]')?.focus({ preventScroll: true });
	}

	return (
		<PageShell>
			<PageShell.Item>
				<PageHeader title={t("search.title")} mark="探" eyebrow={t(mode === "anime" ? "search.eyebrow.anime" : "search.eyebrow.manga")} />
			</PageShell.Item>
			<PageShell.Item>
				<SearchTop mode={mode} form={form} sources={sources} loading={sourcesLoading} activeFilters={activeFilters} />
			</PageShell.Item>
			<PageShell.Item>
				{/* The sources can turn out to be none after the page is up: it fades before the empty state takes its place. */}
				<AnimatePresence mode="wait" initial={false}>
					{!sourcesLoading && !hasSources ? (
						<SourcesFade key="no-sources">
							<SearchEmptySources />
						</SourcesFade>
					) : (
						<SourcesFade key="page">
							{/* The side column stays put in both states, so the chart keeps drawing while the open page gives way to the results.
							    The columns split on the page's own width, not the window's: with the sidebar open, a 1280 px window left the results
							    about 570 px and cut every release name. */}
							<div className="@container">
								<div className="grid items-start gap-x-8 @min-[68rem]:grid-cols-[minmax(0,7fr)_minmax(22rem,3fr)]">
									{/* What arrives above the results unfolds (the banner, a group), so nothing below it jumps. The list itself grows
							    freely: easing the whole height clipped the rows as they streamed in. */}
									<FoundSeries
										mode={mode}
										query={searchedQuery}
										match={searching ? match : null}
										releases={releases}
										owned={owned}
										onFind={pickRecent}
										settling={phase !== "done" && phase !== "error"}
										openPick={searchParams.get("pick") === "1"}
									/>
									<GlideHeight free className="min-w-0">
										<AnimatePresence mode="wait" initial={false}>
											<StateSwap key={searching ? "results" : "open"} className="min-w-0">
												{searching ? (
													<SearchFound
														mode={mode}
														form={form}
														sources={sources}
														library={library}
														sourceNames={sourceNames}
														libraryKeys={libraryKeys}
														parsedByKey={parsedByKey}
														activeFilters={activeFilters}
													/>
												) : (
													// Level with the side card's title (its border and padding), so the two columns' titles read as one line.
													<div className="flex flex-col @min-[68rem]:pt-[21px]">
														<SavedSearches mode={mode} sourceNames={sourceNames} onRun={form.runSaved} />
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
											</StateSwap>
										</AnimatePresence>
									</GlideHeight>
									{/* Under the page, the two cards sit side by side once there is room for both. */}
									<aside className="grid items-start gap-x-4 @max-[68rem]:pt-8 @min-[44rem]:@max-[68rem]:grid-cols-2 @min-[68rem]:sticky @min-[68rem]:top-6">
										{/* The sources are known a moment after the page is up. */}
										<Fold open={answers.lanes.length > 0}>
											<div className="pb-4">
												<SourceAnswers view={answers} />
											</div>
										</Fold>
										{prefs.showPlanList && <PlanToWatch mode={mode} compact={searching} onFind={pickRecent} onBrowse={browse} />}
									</aside>
								</div>
							</div>
							{/* The genre tiles want the page's whole width, so they sit under both columns, on the open page only. Outside the grid, so
						    the sticky column stops above them instead of sliding over them. */}
							<AnimatePresence initial={false}>
								{!searching && (
									<StateSwap key="wander" className="pt-12">
										<WanderByGenre mode={mode} fold={genresFold} onFold={foldGenres} onPick={pickRecent} />
									</StateSwap>
								)}
							</AnimatePresence>
						</SourcesFade>
					)}
				</AnimatePresence>
			</PageShell.Item>
			<SearchDialogs get={get} paste={paste} />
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
