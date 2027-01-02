import {
	AUDIO_FILTERS,
	SUBS_FILTERS,
	type SavedSearchFilters,
	type SearchFilters,
	type SearchHit,
	type SeriesCard,
	type SourceAnswer,
} from "@/api/Search/index.ts";
import { mergeLeftOut } from "./leftOut.ts";

import type { NumRange, ParsedRelease } from "@/api/Parse/index.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Source } from "@/api/Sources/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

export type SearchPhase = "idle" | "searching" | "partial" | "done" | "error";
export type GetPhase = "idle" | "loading" | "confirm" | "queued" | "error";
export type SearchKind = "all" | "episodes" | "batches";
export type SearchSort = "seeders" | "size" | "date";

export const RESOLUTION_STEPS = ["480", "720", "1080", "2160"] as const;
/** Manga has no resolution: a release is a digital edition or a scan (RC-20). */
export const MANGA_QUALITY = ["digital", "scan"] as const;
export const SEEDER_STEPS = [0, 5, 10, 20, 50] as const;
export const RECENT_STORAGE_KEY = "enten.search.recent";
export const MAX_RECENT_SEARCHES = 8;

/** The name a torrent most likely carries: release groups name series in romaji. */
export function searchName({ titleRomaji, title }: Pick<SeriesCard, "title" | "titleRomaji">): string {
	return titleRomaji ?? title;
}

/** "28 episodes · next Fri 23:00". Empty when nobody knows either. */
export function seriesFacts(
	{ episodes, chapters, nextAiring }: Pick<SeriesCard, "episodes" | "chapters" | "nextAiring">,
	mode: Mode,
	{ t, intl }: Pick<IntlState, "t" | "intl">,
): string {
	const units = mode === "anime" ? episodes : chapters;
	const when = nextAiring && intl.formatDate(nextAiring.at, { weekday: "short", hour: "2-digit", minute: "2-digit" });
	return [
		units !== null && t(mode === "anime" ? "search.match.episodes" : "search.match.chapters", { count: units }),
		when && t("search.match.next", { when: nextAiring?.about ? t("time.about", { when }) : when }),
	]
		.filter(Boolean)
		.join(" · ");
}

/** Demo rows when the webview is not talking to Tauri. */
export const DEMO_HITS: Array<SearchHit> = [
	{
		title: "[SubsPlease] Frieren - 01 (1080p)",
		magnet: "magnet:?xt=urn:btih:abcdef0123456789abcdef0123456789abcdef01",
		torrentUrl: null,
		infohash: "abcdef0123456789abcdef0123456789abcdef01",
		sizeBytes: 1_400_000_000,
		seeders: 120,
		leechers: 4,
		publishedUnix: Math.floor(Date.now() / 1000) - 3600 * 6,
		trusted: true,
		remake: false,
		category: "Anime",
		detailsUrl: null,
		sourceId: "demo.a",
		alsoOn: ["demo.b"],
		sourceCount: 2,
	},
	{
		title: "[Erai-raws] Frieren - 01 [720p][Multiple Subtitle]",
		magnet: "magnet:?xt=urn:btih:1122334455667788990011223344556677889900",
		torrentUrl: null,
		infohash: "1122334455667788990011223344556677889900",
		sizeBytes: 450_000_000,
		seeders: 80,
		leechers: 12,
		publishedUnix: Math.floor(Date.now() / 1000) - 3600 * 30,
		trusted: true,
		remake: false,
		category: "Anime",
		detailsUrl: null,
		sourceId: "demo.b",
		alsoOn: [],
		sourceCount: 1,
	},
	{
		title: "[Group] Batch S01 (1080p)",
		magnet: "magnet:?xt=urn:btih:fedcba9876543210fedcba9876543210fedcba98",
		torrentUrl: null,
		infohash: "fedcba9876543210fedcba9876543210fedcba98",
		sizeBytes: 12_000_000_000,
		seeders: 45,
		leechers: 2,
		publishedUnix: Math.floor(Date.now() / 1000) - 86400 * 14,
		trusted: false,
		remake: false,
		category: "Anime",
		detailsUrl: null,
		sourceId: "demo.a",
		alsoOn: [],
		sourceCount: 1,
	},
];

export function hitKey(hit: SearchHit, index: number): string {
	return hit.infohash ?? `${hit.sourceId}:${hit.title}:${index}`;
}

/** What the match banner says about the releases: how many, from how many sources, the healthiest, and who made a batch. */
export type ReleaseSummary = {
	count: number;
	sources: number;
	/** The most seeded release's group and quality, when its name says them. */
	healthiest: { group: string; quality: string | null } | null;
	/** The group behind the most seeded batch, if there is one. */
	batchBy: string | null;
};

export function summarizeReleases(
	items: ReadonlyArray<SearchHit>,
	parsedByKey: Readonly<Record<string, ParsedRelease>>,
	sourceFilter: ReadonlyArray<string> = [],
): ReleaseSummary {
	const shown = items.map((hit, index) => ({ hit, parsed: parsedByKey[hitKey(hit, index)] })).filter(({ hit }) => hitMatchesSources(hit, sourceFilter));
	const bySeeders = [...shown].sort((a, b) => (b.hit.seeders ?? -1) - (a.hit.seeders ?? -1));
	const top = bySeeders.find(({ parsed }) => parsed?.group);
	const batch = bySeeders.find(({ parsed }) => parsed?.isBatch && parsed.group);
	const sources = new Set(shown.flatMap(({ hit }) => [hit.sourceId, ...hit.alsoOn]));
	return {
		count: shown.length,
		sources: sources.size,
		healthiest: top?.parsed?.group ? { group: top.parsed.group, quality: qualityTags(top.parsed)[0] ?? null } : null,
		batchBy: batch?.parsed?.group ?? null,
	};
}

/** Indexes Safety keeps selected (allow / warn / deselect-as-selected). */
/** `sort=new` is the docs' name for newest first (`date`); both are read. */
export function parseSort(raw: string | null): SearchSort {
	switch (raw) {
		case "size":
		case "date":
			return raw;
		case "new":
			return "date";
		default:
			return "seeders";
	}
}

export function kindFromBatches(batches: boolean | null | undefined): SearchKind {
	if (batches === true) return "batches";
	if (batches === false) return "episodes";
	return "all";
}

export function batchesFromKind(kind: SearchKind): boolean | null {
	switch (kind) {
		case "batches":
			return true;
		case "episodes":
			return false;
		default:
			return null;
	}
}

/** Manga calls the two kinds chapters and volumes. */
export const KIND_LABEL: Record<Mode, Record<SearchKind, string>> = {
	anime: { all: "search.kind.all", episodes: "search.kind.episodes", batches: "search.kind.batches" },
	manga: { all: "search.kind.all", episodes: "search.kind.chapters", batches: "search.kind.volumes" },
};

/** A quality step as its chip names it: 4K, 1080p, Digital. */
export function qualityLabel(step: string, t: (key: string) => string): string {
	if (step === "2160") return "4K";
	return /^\d+$/.test(step) ? `${step}p` : t(`search.filters.quality.${step}`);
}

/** Source tiles by health, like the Sources page: primary when it answers, amber when slow, red when it does not. */
export const SOURCE_TILE: Record<Source["health"], string> = {
	ok: "bg-primary text-primary-foreground",
	slow: "bg-amber-500 text-white",
	failing: "bg-red-600 text-white",
};

export function parseKind(raw: string | null): SearchKind {
	switch (raw) {
		case "episodes":
		case "single":
			return "episodes";
		case "batches":
		case "batch":
			return "batches";
		default:
			return "all";
	}
}

export function parseSourceFilter(raw: string | null): Array<string> {
	if (!raw) return [];
	return raw
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);
}

/** A quality from a link: `1080p` or `1080`, `digital`, `scan`. Anything else is dropped. */
function parseQuality(raw: string | null): string | null {
	const value = raw?.trim().toLowerCase().replace(/p$/, "") ?? "";
	return ([...RESOLUTION_STEPS, ...MANGA_QUALITY] as ReadonlyArray<string>).includes(value) ? value : null;
}

/** What a link leaves out: `not=720p,multi sub`. */
function excludeFrom(raw: string | null): Array<string> | null {
	const words = mergeLeftOut([], (raw ?? "").split(","));
	return words.length > 0 ? words : null;
}

/**
 * The filters a link carries, by the names in the docs (`qual`, `trusted`, `seed`, `kind=single|batch`) and the older ones this page
 * wrote before (`res`, `seeders`, `kind=episodes|batches`, `batches`).
 */
export function filtersFromParams(params: URLSearchParams): SearchFilters {
	const group = params.get("group")?.trim() || null;
	const trusted = params.get("trusted");
	const seedersRaw = params.get("seed") ?? params.get("seeders");
	const kind = parseKind(params.get("kind"));
	const batchesParam = params.get("batches");
	const minSeeders = seedersRaw !== null && seedersRaw !== "" ? Number(seedersRaw) : null;
	const batches = kind !== "all" ? batchesFromKind(kind) : batchesParam === "1" ? true : batchesParam === "0" ? false : null;

	return {
		resolution: parseQuality(params.get("qual") ?? params.get("res")),
		group,
		trustedOnly: trusted === "1" ? true : null,
		minSeeders: minSeeders !== null && Number.isFinite(minSeeders) && minSeeders > 0 ? minSeeders : null,
		batches,
		audio: AUDIO_FILTERS.find((value) => value === params.get("audio")) ?? null,
		subs: SUBS_FILTERS.find((value) => value === params.get("subs")) ?? null,
		exclude: excludeFrom(params.get("not")),
		exact: params.get("exact") === "1" ? true : null,
	};
}

/** Writes the filters by the names in the docs: `qual=1080p`, `seed=100`, `kind=single|batch`, `sort=new|size`. */
export function writeFiltersToParams(params: URLSearchParams, filters: SearchFilters, sort: SearchSort, sourceFilter: ReadonlyArray<string> = []): void {
	const setOrDelete = (key: string, value: string | null | undefined): void => {
		if (value) params.set(key, value);
		else params.delete(key);
	};

	const kind = kindFromBatches(filters.batches);
	const quality = filters.resolution ?? null;
	setOrDelete("qual", quality !== null && /^\d+$/.test(quality) ? `${quality}p` : quality);
	setOrDelete("group", filters.group?.trim() || null);
	setOrDelete("trusted", filters.trustedOnly === true ? "1" : null);
	setOrDelete("seed", filters.minSeeders !== null && filters.minSeeders !== undefined && filters.minSeeders > 0 ? String(filters.minSeeders) : null);
	setOrDelete("kind", kind === "all" ? null : kind === "batches" ? "batch" : "single");
	setOrDelete("audio", filters.audio ?? null);
	setOrDelete("subs", filters.subs ?? null);
	setOrDelete("not", (filters.exclude ?? []).join(",") || null);
	setOrDelete("exact", filters.exact === true ? "1" : null);
	for (const old of ["batches", "res", "seeders"]) params.delete(old);
	setOrDelete("sort", sort === "seeders" ? null : sort === "date" ? "new" : sort);
	setOrDelete("src", sourceFilter.length > 0 ? sourceFilter.join(",") : null);
}

/**
 * The filters of a saved search in one shape, so two that mean the same compare equal: unset and default values drop out (no group, any
 * kind, no seeder floor, sort by seeders, every source) and the sources are in order.
 */
function savedFiltersShape(filters: SavedSearchFilters): string {
	return JSON.stringify([
		filters.resolution || null,
		filters.group?.trim() || null,
		filters.trustedOnly === true,
		(filters.minSeeders ?? 0) > 0 ? filters.minSeeders : 0,
		typeof filters.batches === "boolean" ? filters.batches : null,
		filters.audio || null,
		filters.subs || null,
		[...(filters.exclude ?? [])].sort(),
		filters.exact === true,
		filters.sort ?? "seeders",
		[...(filters.sources ?? [])].sort(),
	]);
}

/** Whether a saved search holds the same filters as the screen, so *Save search* can say Saved, or offer to update it. */
export function sameSavedFilters(a: SavedSearchFilters, b: SavedSearchFilters): boolean {
	return savedFiltersShape(a) === savedFiltersShape(b);
}

/**
 * A release's sources in the order a row names them: with sources picked, a picked one leads, so a row shown for Tokyo Toshokan says
 * *Tokyo Toshokan +1* rather than the source that answered first.
 *
 * @example
 * ```ts
 * hitSourceOrder({ sourceId: "nyaa", alsoOn: ["tosho"] }, ["tosho"]); // ["tosho", "nyaa"]
 * ```
 */
export function hitSourceOrder(hit: Pick<SearchHit, "sourceId" | "alsoOn">, sourceFilter: ReadonlyArray<string> = []): Array<string> {
	const ids = [hit.sourceId, ...hit.alsoOn];
	if (sourceFilter.length === 0) return ids;
	const picked = new Set(sourceFilter);
	return [...ids.filter((id) => picked.has(id)), ...ids.filter((id) => !picked.has(id))];
}

/**
 * Whether a finished search already holds what `picks` would bring: it asked just those sources, or every one of them answered in it.
 * Then the rows on screen only need narrowing, and no source is asked again. `asked` and `picks` are ids; empty means all.
 *
 * @example
 * ```ts
 * coversSources([], [{ id: "nyaa", state: "answered", ms: 800 }], ["nyaa"]); // true
 * coversSources(["nyaa"], [{ id: "nyaa", state: "answered", ms: 800 }], []); // false: the others were never asked
 * ```
 */
export function coversSources(asked: ReadonlyArray<string>, answers: ReadonlyArray<SourceAnswer>, picks: ReadonlyArray<string>): boolean {
	if ([...asked].sort().join() === [...picks].sort().join()) return true;
	return picks.length > 0 && picks.every((id) => answers.some((answer) => answer.id === id && answer.state === "answered"));
}

export function hitMatchesSources(hit: SearchHit, sourceFilter: ReadonlyArray<string>): boolean {
	if (sourceFilter.length === 0) return true;
	const ids = new Set([hit.sourceId, ...hit.alsoOn]);
	return sourceFilter.some((id) => ids.has(id));
}

export function compareHits(a: SearchHit, b: SearchHit, sort: SearchSort, libraryFirst = false, aInLibrary = false, bInLibrary = false): number {
	if (libraryFirst) {
		const lib = Number(bInLibrary) - Number(aInLibrary);
		if (lib !== 0) return lib;
	}
	const rank = (b.rank ?? 0) - (a.rank ?? 0);
	if (rank !== 0) return rank;
	const trust = Number(b.trusted) - Number(a.trusted);
	if (trust !== 0) return trust;
	switch (sort) {
		case "size":
			return (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0);
		case "date":
			return (b.publishedUnix ?? 0) - (a.publishedUnix ?? 0);
		default:
			return (b.seeders ?? 0) - (a.seeders ?? 0);
	}
}

export function sortHits(items: ReadonlyArray<SearchHit>, sort: SearchSort): Array<SearchHit> {
	return [...items].sort((a, b) => compareHits(a, b, sort));
}

/** A name as words alone: "Re:ZERO -Starting Life-" and "re zero starting life" are the same. */
export function normalizeTitleKey(value: string): string {
	return value
		.toLowerCase()
		.replace(/['’`]/g, "")
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}

/** Under this, a name is a word that is in every other title. */
const SHORTEST_KEY = 3;

/** The words of a name without the episode it may end in. */
function nameKey(value: string): string {
	return normalizeTitleKey(value)
		.replace(/\b(?:s\d+\s*)?e?\d{1,3}(?:\s*[-–]\s*\d{1,3})?\b/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** What a series of the library is called, as search rows are compared: one key for each of its names. */
export function titleKeys({ title, titleRomaji, titleNative }: Pick<LibraryItem, "title" | "titleRomaji" | "titleNative">): Array<string> {
	return [title, titleRomaji, titleNative ?? ""].map(nameKey).filter((key) => key.length >= SHORTEST_KEY);
}

/** One has the other in it, as whole words: *Air* is not in "Fairy Tail". */
function sameName(a: string, b: string): boolean {
	return ` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `);
}

export function hitInLibrary(hit: SearchHit, parsed: ParsedRelease | null | undefined, libraryKeys: ReadonlyArray<string>): boolean {
	if (libraryKeys.length === 0) return false;
	// The parsed name when there is one: the whole release name also has the group and the quality in it.
	const key = nameKey(parsed?.title || hit.title);
	return key.length >= SHORTEST_KEY && libraryKeys.some((name) => sameName(key, name));
}

/** The series of the library a search names, the closest name first. */
export function libraryMatches(items: ReadonlyArray<LibraryItem>, query: string, most = 6): Array<LibraryItem> {
	const asked = nameKey(query);
	if (asked.length < SHORTEST_KEY) return [];
	return items
		.map((item) => {
			const names = titleKeys(item).filter((name) => sameName(name, asked));
			return { item, off: Math.min(...names.map((name) => Math.abs(name.length - asked.length))) };
		})
		.filter(({ off }) => Number.isFinite(off))
		.sort((a, b) => a.off - b.off)
		.slice(0, most)
		.map(({ item }) => item);
}

type RecentMap = {
	anime: Array<string>;
	manga: Array<string>;
};

function readRecentMap(): RecentMap {
	if (typeof localStorage === "undefined") return { anime: [], manga: [] };
	try {
		const raw = localStorage.getItem(RECENT_STORAGE_KEY);
		if (!raw) return { anime: [], manga: [] };
		const parsed = JSON.parse(raw) as Partial<RecentMap>;
		return {
			anime: Array.isArray(parsed.anime) ? parsed.anime.filter((q): q is string => typeof q === "string") : [],
			manga: Array.isArray(parsed.manga) ? parsed.manga.filter((q): q is string => typeof q === "string") : [],
		};
	} catch {
		return { anime: [], manga: [] };
	}
}

export function readRecentSearches(mode: "anime" | "manga"): Array<string> {
	return readRecentMap()[mode].slice(0, MAX_RECENT_SEARCHES);
}

export function pushRecentSearch(mode: "anime" | "manga", query: string): Array<string> {
	const q = query.trim();
	if (!q) return readRecentSearches(mode);
	const map = readRecentMap();
	const next = [q, ...map[mode].filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, MAX_RECENT_SEARCHES);
	map[mode] = next;
	writeRecentMap(map);
	return next;
}

function writeRecentMap(map: RecentMap): void {
	if (typeof localStorage === "undefined") return;
	try {
		localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(map));
	} catch {
		/* ignore quota */
	}
}

export function removeRecentSearch(mode: "anime" | "manga", query: string): Array<string> {
	const map = readRecentMap();
	map[mode] = map[mode].filter((item) => item !== query);
	writeRecentMap(map);
	return map[mode].slice(0, MAX_RECENT_SEARCHES);
}

export function clearRecentSearches(mode: "anime" | "manga"): Array<string> {
	const map = readRecentMap();
	map[mode] = [];
	writeRecentMap(map);
	return [];
}

export function formatAge(publishedUnix: number | null, nowSecs: number): string | null {
	if (publishedUnix === null || publishedUnix === undefined || !Number.isFinite(publishedUnix)) return null;
	const delta = Math.max(0, nowSecs - publishedUnix);
	if (delta < 60) return "<1m";
	if (delta < 3600) return `${Math.floor(delta / 60)}m`;
	if (delta < 86400) return `${Math.floor(delta / 3600)}h`;
	if (delta < 86400 * 30) return `${Math.floor(delta / 86400)}d`;
	if (delta < 86400 * 365) return `${Math.floor(delta / (86400 * 30))}mo`;
	return `${Math.floor(delta / (86400 * 365))}y`;
}

export function formatNumRange(range: NumRange | undefined): string | null {
	if (!range) return null;
	return range.start === range.end ? String(range.start) : `${range.start}–${range.end}`;
}

/** Compact unit label from a parse: E01, C12–14, V3, or the word for a batch. */
export function formatUnitTag(parsed: ParsedRelease | null | undefined, mode: "anime" | "manga", t: IntlState["t"]): string | null {
	if (!parsed) return null;
	if (parsed.isBatch) return t("series.releases.pack");
	if (mode === "manga") {
		const chapters = formatNumRange(parsed.chapters);
		if (chapters) return `C${chapters}`;
		const volumes = formatNumRange(parsed.volumes);
		if (volumes) return `V${volumes}`;
		return null;
	}
	const episodes = formatNumRange(parsed.episodes);
	if (!episodes) return null;
	const season = parsed.season !== undefined ? `S${parsed.season}` : "";
	return `${season}E${episodes}`;
}

export function qualityTags(parsed: ParsedRelease | null | undefined): Array<string> {
	if (!parsed) return [];
	const tags: Array<string> = [];
	if (parsed.resolution) tags.push(parsed.resolution.endsWith("p") ? parsed.resolution : `${parsed.resolution}p`);
	if (parsed.videoCodec) tags.push(parsed.videoCodec);
	if (parsed.source) tags.push(parsed.source);
	// Dual audio and the subtitle tag show as language badges when the name states languages.
	if (parsed.audio && !(parsed.languages?.dualAudio && /dual/i.test(parsed.audio))) tags.push(parsed.audio);
	if (parsed.subsLang && !parsed.languages) tags.push(parsed.subsLang);
	if (parsed.version !== undefined && parsed.version > 1) tags.push(`v${parsed.version}`);
	return tags;
}

/** Rough tags for the Vite-only demo path (no `parse_title` IPC). */
export function demoParse(title: string, mode: "anime" | "manga"): ParsedRelease {
	const group = title.match(/^\[([^\]]+)\]/)?.[1];
	const resolution = title.match(/\b(480|720|1080|2160)p?\b/i)?.[1];
	const episode = title.match(/\b(?:S\d+\s*)?E?(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\b/i);
	const isBatch = /batch/i.test(title);
	return {
		kind: mode,
		title: title
			.replace(/^\[[^\]]+\]\s*/, "")
			.replace(/\s*[[(][^)\]]+[\])]\s*/g, " ")
			.replace(/\s+[-–—]\s+(?:S\d+)?E?\d+\s*$/i, "")
			.trim(),
		altTitles: [],
		isBatch,
		group: group || undefined,
		resolution: resolution || undefined,
		episodes: !isBatch && mode === "anime" && episode ? { start: Number(episode[1]), end: Number(episode[2] ?? episode[1]) } : undefined,
		extras: [],
	};
}
