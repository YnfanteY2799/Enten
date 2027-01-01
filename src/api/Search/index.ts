import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { queryOptions } from "@tanstack/react-query";

import type { Mode } from "@/types/common.ts";

export type SearchFilters = {
	resolution?: string | null;
	group?: string | null;
	trustedOnly?: boolean | null;
	minSeeders?: number | null;
	batches?: boolean | null;
	/** Audio the release carries. A name that says nothing counts as Japanese. */
	audio?: AudioFilter | null;
	/** Subtitles the release carries. Multi-sub releases count for every language. */
	subs?: SubsFilter | null;
	/** Ask only these sources, by id: the others get no request, so nobody waits for them. Empty or missing asks all of them. */
	onlySources?: ReadonlyArray<string> | null;
	/** Releases with one of these are left out: a word, several in a row, a resolution (`720p`), or `dub`. */
	exclude?: ReadonlyArray<string> | null;
	/** Ask only what was typed: no other name of the series, and no number counted the other way. */
	exact?: boolean | null;
};

export type AudioFilter = "ja" | "en" | "es" | "es-419" | "es-ES" | "dual";
export type SubsFilter = "en" | "es" | "es-419" | "es-ES" | "multi";

export const AUDIO_FILTERS: ReadonlyArray<AudioFilter> = ["ja", "en", "es", "es-419", "es-ES", "dual"];
export const SUBS_FILTERS: ReadonlyArray<SubsFilter> = ["en", "es", "es-419", "es-ES", "multi"];

export type SearchHit = {
	title: string;
	magnet: string | null;
	torrentUrl: string | null;
	infohash: string | null;
	sizeBytes: number | null;
	seeders: number | null;
	leechers: number | null;
	publishedUnix: number | null;
	trusted: boolean;
	remake: boolean;
	category: string | null;
	detailsUrl: string | null;
	sourceId: string;
	alsoOn: Array<string>;
	sourceCount: number;
	/** From the source's own preferences (quality, groups, language). Higher sorts first. */
	rank?: number;
};

export type SearchHandle = { handle: string };

export type SearchResultsStatus = "partial" | "done" | "error";

/**
 * How one source did: still being asked, answered, failed, or out of time. When Search asks in order (F84) also `waiting` (its turn has not
 * come) and `skipped` (an earlier source found the title, so it was never asked).
 */
export type SourceAnswerState = "asking" | "answered" | "failed" | "timeout" | "waiting" | "skipped";

/** One source of a search (`sources` on `enten:search-results`). */
export type SourceAnswer = {
	id: string;
	state: SourceAnswerState;
	/** Milliseconds from the start of the search to the answer. `null` while asking. */
	ms: number | null;
};

export type SearchResultsEvent = {
	handle: string;
	status: SearchResultsStatus;
	items: Array<SearchHit>;
	errors?: Array<{ code?: string; message?: string }>;
	/** Every source in the user's order. The first event lists them all as `asking` (in order: the first as `asking`, the rest `waiting`). */
	sources?: Array<SourceAnswer>;
	/** What the sources were asked besides the words that were typed: the other names of the series, its number counted the other way. */
	also?: Array<string>;
};

/** What a result is to the user (F189). Only results of which something is known have one. */
export type ReleaseSigns = {
	/** The key it was asked with. */
	key: string;
	seriesId: number;
	/** A rule that is on would take it. */
	rule: boolean;
	/** Everything in it is on the disk. */
	onDisk: boolean;
	/** Everything in it was watched, or read. */
	watched: boolean;
	/** It is from a disc, and the files that are here come from this: `WEB`. */
	betterThan: string | null;
};

export function searchSigns(mode: Mode, shown: ReadonlyArray<{ key: string; hit: SearchHit }>): Promise<Array<ReleaseSigns>> {
	return invoke<Array<ReleaseSigns>>("search_signs", { mode, shown });
}

export function searchQuery(mode: Mode, query: string, filters?: SearchFilters): Promise<SearchHandle> {
	return invoke<SearchHandle>("search_query", { mode, query, filters: filters ?? null });
}

export function searchCancel(handle: string): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("search_cancel", { handle });
}

/** How long a collected search waits for its last source before keeping what came. */
const COLLECT_TIMEOUT_MS = 20_000;

/**
 * Runs a search and resolves with its rows once every source has answered: for sections that show a finished list (*Fresh from your
 * sources*), not the live results.
 *
 * Trap: the listener goes up before the search starts, because a fast source can answer before `search_query` returns its handle. Events
 * are held until the handle is known, and the search is cancelled when `signal` aborts.
 *
 * Only these words are asked: whoever calls it has the other names already.
 */
export async function searchCollect(mode: Mode, query: string, filters?: SearchFilters, signal?: AbortSignal): Promise<Array<SearchHit>> {
	const held: Array<SearchResultsEvent> = [];
	let handle: string | null = null;
	let last: Array<SearchHit> = [];
	let finish: (items: Array<SearchHit>) => void = () => undefined;
	const done = new Promise<Array<SearchHit>>((resolve) => {
		finish = resolve;
	});
	function take(event: SearchResultsEvent): void {
		last = event.items;
		if (event.status === "done" || event.status === "error") finish(last);
	}
	const unlisten = await listen<SearchResultsEvent>("enten:search-results", ({ payload }) => {
		if (handle === null) held.push(payload);
		else if (payload.handle === handle) take(payload);
	});
	const timer = window.setTimeout(() => finish(last), COLLECT_TIMEOUT_MS);
	const onAbort = (): void => finish(last);
	signal?.addEventListener("abort", onAbort, { once: true });
	try {
		// It was called off before there was anything to cancel.
		signal?.throwIfAborted();
		handle = (await searchQuery(mode, query, { ...filters, exact: true })).handle;
		for (const event of held) if (event.handle === handle) take(event);
		const items = await done;
		if (signal?.aborted) void searchCancel(handle).catch(() => undefined);
		return items;
	} finally {
		window.clearTimeout(timer);
		signal?.removeEventListener("abort", onAbort);
		unlisten();
	}
}

/**
 * The filters that narrow anything, without the empty ones, so `{}` and `{ resolution: null }` share one cached answer.
 *
 * @example
 * ```ts
 * narrowedFilters({ resolution: "1080", group: " ", batches: false }); // { resolution: "1080", batches: false }
 * ```
 */
export function narrowedFilters(filters?: SearchFilters): SearchFilters {
	const out: SearchFilters = {};
	for (const [name, value] of Object.entries(filters ?? {})) {
		const kept = typeof value === "string" ? value.trim() : value;
		if (kept !== null && kept !== undefined && kept !== "" && !(Array.isArray(kept) && kept.length === 0)) Object.assign(out, { [name]: kept });
	}
	return out;
}

/**
 * *Fresh from your sources*: the newest releases every source lists, asked with no words and the hero's filters, so the backend narrows
 * them as it does a search (and asks Nyaa for a dub or Spanish subtitles, `sources/request.rs`). One cached answer per set of filters.
 */
export function freshReleasesOptions(mode: Mode, filters?: SearchFilters) {
	const narrowed = narrowedFilters({ ...filters, exact: null });
	return queryOptions({
		queryKey: ["search-fresh", mode, narrowed] as const,
		queryFn: ({ signal }) => searchCollect(mode, "", Object.keys(narrowed).length > 0 ? narrowed : undefined, signal),
		staleTime: 5 * 60_000,
		retry: false,
	});
}

/** Who tells Enten about series and has IDs of its own. */
export type Tracker = "anilist" | "mal" | "kitsu";

/** A series by the ID a tracker has for it (`SeriesRef` in `ipc.md`). */
export type SeriesRef = { provider: Tracker; id: string };

/** `about`: worked out from the weekday of a show or the rhythm of earlier releases, not said by anybody. */
export type NextAiring = { at: number; unit: number; about: boolean };

/** A series as Search shows it (F2). Times are Unix milliseconds. */
export type SeriesCard = {
	/** What a tracker calls it. `null` for a series that no tracker was asked about. */
	seriesRef: SeriesRef | null;
	/** The local row, once the user has picked this series. */
	seriesId: number | null;
	/** The user's own, else the English one when there is one, else romaji. */
	title: string;
	titleEnglish: string | null;
	titleRomaji: string | null;
	titleNative: string | null;
	format: string | null;
	status: string | null;
	season: string | null;
	year: number | null;
	episodes: number | null;
	chapters: number | null;
	volumes: number | null;
	cover: string | null;
	coverColor: string | null;
	banner: string | null;
	studio: string | null;
	genres: Array<string>;
	nextAiring: NextAiring | null;
};

export type SeriesCandidate = { series: SeriesCard; confidence: number };

/** The series a search names (F2). `linked` at ≥ 0.85 or when picked; below that the banner asks. */
export type SeriesMatch = {
	series: SeriesCard;
	confidence: number;
	linked: boolean;
	picked: boolean;
	/** AniList's top five, best first. Empty when AniList could not be asked. */
	candidates: Array<SeriesCandidate>;
	/** Everything AniList has with that name, best first, at most fifty: seasons, films, specials. `series` is among them. */
	named: Array<SeriesCard>;
};

/** What a saved search restores: the filters, the sort and the source picks as the page holds them. */
export type SavedSearchFilters = SearchFilters & { sort?: string; sources?: Array<string> };

export type SavedSearch = { id: number; mode: Mode; query: string; filters: SavedSearchFilters; notify: boolean; createdAt: number };

export function seriesMatch(mode: Mode, query: string): Promise<SeriesMatch | null> {
	return invoke<SeriesMatch | null>("series_match", { mode, query });
}

export function seriesMatchPick(mode: Mode, query: string, seriesRef: SeriesRef): Promise<SeriesMatch> {
	return invoke<SeriesMatch>("series_match_pick", { mode, query, seriesRef });
}

export function seriesMatchForget(mode: Mode, query: string): Promise<null> {
	return invoke<null>("series_match_forget", { mode, query });
}

/** One AniList lookup per query and mode; the backend caches a day, so a revisit is free. */
/** One *Wander by genre* tile: an AniList genre and its most popular series in the mode. */
export type GenreShelf = { genre: string; series: Array<SeriesCard> };

export function seriesByGenre(mode: Mode): Promise<Array<GenreShelf>> {
	return invoke<Array<GenreShelf>>("series_by_genre", { mode });
}

export function seriesByGenreOptions(mode: Mode) {
	return queryOptions({
		queryKey: ["series-by-genre", mode] as const,
		queryFn: () => seriesByGenre(mode),
		staleTime: 60 * 60_000,
		retry: false,
	});
}

/** A date AniList may only know to the month or the year. */
export type PartialDate = { year: number | null; month: number | null; day: number | null };

export type AnimeSeason = "winter" | "spring" | "summer" | "fall";

/** Where a trailer is. It opens in the browser, once the user asks for it. */
export type Trailer = { site: "youtube" | "dailymotion"; id: string };

/** One series of a season's chart. */
export type SeasonSeries = SeriesCard & {
	starts: PartialDate | null;
	ends: PartialDate | null;
	/** In the library or followed. */
	mine: boolean;
	/** What the people of the tracker give it, 0–100. Most have none before they start. */
	score: number | null;
	trailer: Trailer | null;
};

/** What starts in a season (F28), the most awaited first. Manga: what starts in those three months. The backend caches a day. */
export function seriesSeason(mode: Mode, season: AnimeSeason, year: number): Promise<Array<SeasonSeries>> {
	return invoke<Array<SeasonSeries>>("series_season", { mode, season, year });
}

export function seriesSeasonOptions(mode: Mode, season: AnimeSeason, year: number) {
	return queryOptions({
		queryKey: ["series-season", mode, year, season] as const,
		queryFn: () => seriesSeason(mode, season, year),
		staleTime: 60 * 60_000,
		retry: false,
	});
}

export function seriesMatchOptions(mode: Mode, query: string) {
	return queryOptions({
		queryKey: ["series-match", mode, query] as const,
		queryFn: () => seriesMatch(mode, query),
		enabled: query.trim() !== "",
		staleTime: 10 * 60_000,
		retry: false,
	});
}

export function savedSearchesList(mode: Mode): Promise<Array<SavedSearch>> {
	return invoke<Array<SavedSearch>>("saved_searches_list", { mode });
}

export function savedSearchesAdd(mode: Mode, query: string, filters: SavedSearchFilters): Promise<Array<SavedSearch>> {
	return invoke<Array<SavedSearch>>("saved_searches_add", { mode, query, filters });
}

export function savedSearchesRemove(mode: Mode, id: number): Promise<Array<SavedSearch>> {
	return invoke<Array<SavedSearch>>("saved_searches_remove", { mode, id });
}

export function savedSearchesNotify(mode: Mode, id: number, notify: boolean): Promise<Array<SavedSearch>> {
	return invoke<Array<SavedSearch>>("saved_searches_notify", { mode, id, notify });
}

export function savedSearchesOptions(mode: Mode) {
	return queryOptions({
		queryKey: ["saved-searches", mode] as const,
		queryFn: () => savedSearchesList(mode),
	});
}
