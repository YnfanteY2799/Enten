import type { SearchFilters, SearchHit } from "@/api/Search/index.ts";
import type { NumRange, ParsedRelease } from "@/api/Parse/index.ts";
import type { SafetyReport } from "@/api/Safety/index.ts";

export type SearchPhase = "idle" | "searching" | "partial" | "done" | "error";
export type GetPhase = "idle" | "loading" | "confirm" | "queued" | "error";
export type SearchKind = "all" | "episodes" | "batches";
export type SearchSort = "seeders" | "size" | "date";

export const RESOLUTION_STEPS = ["480", "720", "1080", "2160"] as const;
export const SEEDER_STEPS = [0, 5, 10, 20, 50] as const;
export const RECENT_STORAGE_KEY = "enten.search.recent";
export const MAX_RECENT_SEARCHES = 8;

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

export function ipcMessage(cause: unknown, fallback: string): string {
	if (typeof cause === "string" && cause) return cause;

	if (cause && typeof cause === "object" && "message" in cause) {
		const message = (cause as { message?: unknown }).message;
		if (typeof message === "string" && message) return message;
	}

	return cause instanceof Error && cause.message ? cause.message : fallback;
}

export function formatSizeBytes(bytes: number | null): string {
	if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "—";
	const units = ["B", "KiB", "MiB", "GiB", "TiB"] as const;
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const digits = unit === 0 ? 0 : value >= 10 ? 0 : 1;
	return `${value.toFixed(digits)} ${units[unit]}`;
}

export function hitKey(hit: SearchHit, index: number): string {
	return hit.infohash ?? `${hit.sourceId}:${hit.title}:${index}`;
}

/** Indexes Safety keeps selected (allow / warn / deselect-as-selected). */
export function selectedFileIndexes(report: SafetyReport): Array<number> {
	return report.files.filter((file) => file.selected && file.decision !== "block").map((file) => file.index);
}

/** Drawer filters only — kind tabs own `batches`. */
export function filtersActive(filters: SearchFilters): boolean {
	return (
		Boolean(filters.resolution) ||
		Boolean(filters.group?.trim()) ||
		filters.trustedOnly === true ||
		(filters.minSeeders !== null && filters.minSeeders !== undefined && filters.minSeeders > 0)
	);
}

export function emptyFilters(keepBatches: boolean | null | undefined = null): SearchFilters {
	return {
		resolution: null,
		group: null,
		trustedOnly: null,
		minSeeders: null,
		batches: keepBatches ?? null,
	};
}

export function parseSort(raw: string | null): SearchSort {
	switch (raw) {
		case "size":
		case "date":
			return raw;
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

export function filtersFromParams(params: URLSearchParams): SearchFilters {
	const res = params.get("res")?.trim() || null;
	const group = params.get("group")?.trim() || null;
	const trusted = params.get("trusted");
	const seedersRaw = params.get("seeders");
	const kind = parseKind(params.get("kind"));
	const batchesParam = params.get("batches");
	const minSeeders = seedersRaw !== null && seedersRaw !== "" ? Number(seedersRaw) : null;
	const batches = kind !== "all" ? batchesFromKind(kind) : batchesParam === "1" ? true : batchesParam === "0" ? false : null;

	return {
		resolution: res && (RESOLUTION_STEPS as ReadonlyArray<string>).includes(res) ? res : null,
		group,
		trustedOnly: trusted === "1" ? true : null,
		minSeeders: minSeeders !== null && Number.isFinite(minSeeders) && minSeeders > 0 ? minSeeders : null,
		batches,
	};
}

export function writeFiltersToParams(params: URLSearchParams, filters: SearchFilters, sort: SearchSort, sourceFilter: ReadonlyArray<string> = []): void {
	const setOrDelete = (key: string, value: string | null | undefined): void => {
		if (value) params.set(key, value);
		else params.delete(key);
	};

	const kind = kindFromBatches(filters.batches);
	setOrDelete("res", filters.resolution ?? null);
	setOrDelete("group", filters.group?.trim() || null);
	setOrDelete("trusted", filters.trustedOnly === true ? "1" : null);
	setOrDelete("seeders", filters.minSeeders !== null && filters.minSeeders !== undefined && filters.minSeeders > 0 ? String(filters.minSeeders) : null);
	setOrDelete("kind", kind === "all" ? null : kind);
	params.delete("batches");
	setOrDelete("sort", sort === "seeders" ? null : sort);
	setOrDelete("src", sourceFilter.length > 0 ? sourceFilter.join(",") : null);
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

export function normalizeTitleKey(value: string): string {
	return value
		.toLowerCase()
		.replace(/[\[\](){}_.\-]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** Strip episode/batch noise so torrent names can match search hits. */
export function libraryTitleKey(raw: string, mode: "anime" | "manga"): string {
	const parsed = demoParse(raw, mode);
	const base = normalizeTitleKey(parsed.title || raw);
	return base
		.replace(/\b(?:s\d+\s*)?e?\d{1,3}(?:\s*[-–]\s*\d{1,3})?\b/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

export function hitInLibrary(hit: SearchHit, parsed: ParsedRelease | null | undefined, libraryKeys: ReadonlyArray<string>): boolean {
	if (libraryKeys.length === 0) return false;
	const candidates = [normalizeTitleKey(hit.title), parsed?.title ? normalizeTitleKey(parsed.title) : ""]
		.filter(Boolean)
		.map((key) =>
			key
				.replace(/\b(?:s\d+\s*)?e?\d{1,3}(?:\s*[-–]\s*\d{1,3})?\b/g, " ")
				.replace(/\s+/g, " ")
				.trim(),
		)
		.filter((key) => key.length >= 3);
	if (candidates.length === 0) return false;
	return libraryKeys.some((lib) => lib.length >= 3 && candidates.some((c) => c.includes(lib) || lib.includes(c)));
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
	if (typeof localStorage !== "undefined") {
		try {
			localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(map));
		} catch {
			/* ignore quota */
		}
	}
	return next;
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

/** Compact unit label from a parse: E01, C12–14, V3, or Batch. */
export function formatUnitTag(parsed: ParsedRelease | null | undefined, mode: "anime" | "manga"): string | null {
	if (!parsed) return null;
	if (parsed.isBatch) return "Batch";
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
	if (parsed.audio) tags.push(parsed.audio);
	if (parsed.subsLang) tags.push(parsed.subsLang);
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
			.replace(/\s*[\[(][^)\]]+[\])]\s*/g, " ")
			.trim(),
		altTitles: [],
		isBatch,
		group: group || undefined,
		resolution: resolution || undefined,
		episodes: !isBatch && mode === "anime" && episode ? { start: Number(episode[1]), end: Number(episode[2] ?? episode[1]) } : undefined,
		extras: [],
	};
}
