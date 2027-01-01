import { searchCollect, type SearchHit } from "@/api/Search/index.ts";
import { compareHits, hitKey } from "@/components/pages/Search/utils/index.ts";
import { parseHits } from "@/components/pages/Search/utils/useParsedTitles.ts";
import { isCancelledError, queryOptions, type QueryClient } from "@tanstack/react-query";

import type { SeriesDetail, Unit } from "@/api/Library/index.ts";
import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { Mode } from "@/types/common.ts";

/** A search result that is this series, with what its name says. */
export type Release = {
	key: string;
	hit: SearchHit;
	parsed: ParsedRelease;
	/** The series it is filed under: an entry that is part of this one here, and that release names still call by its own name. */
	of?: number;
};

export type ReleaseQuality = "all" | "1080" | "720" | "digital" | "scan";

/** What the picker offers: a manga release has no resolution, it is a digital edition or a scan. */
export const QUALITIES: Record<Mode, ReadonlyArray<ReleaseQuality>> = { anime: ["all", "1080", "720"], manga: ["all", "digital", "scan"] };

/** What every question about releases starts with in the cache. */
export const RELEASES_KEY = "series-releases";
/** Answers are good for this long; *Look again* asks before that. */
const STALE_MS = 10 * 60_000;
/** With this many releases of one episode there is a choice, and no more questions are asked. */
const ENOUGH = 3;

const SEASON_WORDS: ReadonlyArray<RegExp> = [/\b(\d{1,2})(?:st|nd|rd|th) season\b/i, /\bseason (\d{1,2})\b/i, /\bS(\d{1,2})\b(?!\w)/, /\s([2-9])$/];
const ROMAN: Readonly<Record<string, number>> = { II: 2, III: 3, IV: 4, V: 5 };

/**
 * A title without its season, and which season it is. AniList writes "2nd Season", release groups write "S2".
 *
 * @example
 * ```ts
 * splitSeason("Sousou no Frieren 2nd Season"); // { base: "Sousou no Frieren", season: 2 }
 * ```
 */
export function splitSeason(title: string): { base: string; season: number | null } {
	const whole = title.replace(/\b(?:part|cour) \d+\b/i, " ").trim();
	for (const pattern of SEASON_WORDS) {
		const found = whole.match(pattern);
		// "86" or "Season 2" alone is a name, not a season of nothing.
		if (found && found[0].trim() !== whole) return { base: tidy(whole.replace(pattern, " ")), season: Number(found[1]) };
	}
	const roman = whole.match(/\s(II|III|IV|V)$/);
	if (roman?.[1]) return { base: tidy(whole.slice(0, roman.index)), season: ROMAN[roman[1]] ?? null };
	return { base: tidy(whole), season: null };
}

function tidy(text: string): string {
	return text
		.replace(/\s+/g, " ")
		.replace(/[\s:–-]+$/, "")
		.trim();
}

/** Letters and digits only, so "Re:Zero" and "Re Zero" are the same. */
function nameKey(title: string): string {
	return title
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "");
}

/** A title as a search box takes it. A dash in front of a word means "without it" on some sites. */
function searchWords(title: string): string {
	return title
		.replace(/[^\p{L}\p{N}'’]+/gu, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** What releases of a series are called. */
export type SeriesNames = { keys: ReadonlySet<string>; season: number; searches: ReadonlyArray<string> };

export function namesOf({ series, synonyms }: Pick<SeriesDetail, "series" | "synonyms">): SeriesNames {
	const { titleEnglish, titleRomaji, titleNative } = series;
	// Not `title`: that can be the user's own name for it, which no release has.
	const main = [titleRomaji, titleEnglish].filter((name): name is string => Boolean(name));
	const season = main.map((name) => splitSeason(name).season).find((found) => found !== null) ?? 1;
	const all = [...main, titleNative, ...synonyms].filter((name): name is string => Boolean(name)).map((name) => splitSeason(name).base);
	const searches = [...new Set(main.map((name) => searchWords(splitSeason(name).base)))].filter((words) => words.length >= 2);
	return { season, searches, keys: new Set(all.map(nameKey).filter((key) => key.length >= 2)) };
}

/** Whether a release's name says it is this series, and this season of it. */
export function isOfSeries(parsed: ParsedRelease, names: SeriesNames, mode: Mode): boolean {
	const own = splitSeason(parsed.title);
	if (mode === "anime" && (parsed.season ?? own.season ?? 1) !== names.season) return false;
	return [own.base, ...parsed.altTitles.map((title) => splitSeason(title).base)].some((title) => names.keys.has(nameKey(title)));
}

/** Holds more than one episode or chapter. */
export function isPack({ parsed }: Release): boolean {
	const range = parsed.episodes ?? parsed.chapters ?? parsed.volumes;
	return parsed.isBatch || (range !== undefined && range.end > range.start);
}

const within = (range: { start: number; end: number } | undefined, number: number): boolean =>
	range !== undefined && number >= range.start && number <= range.end;

/** Whether a release has this unit in it. `alone`: the series is one film or one chapter, whose name has no number. */
export function covers(release: Release, unit: Pick<Unit, "kind" | "number" | "volume">, alone: boolean): boolean {
	const { episodes, chapters, volumes, isBatch } = release.parsed;
	switch (unit.kind) {
		case "episode":
			return episodes ? within(episodes, unit.number) : isBatch || alone;
		case "chapter":
			if (chapters && !(volumes && volumes.end > volumes.start)) return within(chapters, unit.number);
			return volumes ? unit.volume !== null && within(volumes, unit.volume) : alone;
		case "volume":
			return !chapters && within(volumes, unit.number);
		default:
			return false;
	}
}

/** "Erai-raws 1080p", or the whole name when no group is in it. */
export const shortName = (parsed: ParsedRelease, name: string): string =>
	[parsed.group ?? name, parsed.resolution && `${parsed.resolution.replace(/p$/, "")}p`].filter(Boolean).join(" ");

type Named = { parsed: ParsedRelease; name: string };

/** The same group and quality is the same thing, whatever the size says. */
export const isAlike = (a: Named, b: Named): boolean =>
	Boolean(a.parsed.group) && shortName(a.parsed, a.name).toLowerCase() === shortName(b.parsed, b.name).toLowerCase();

/** One episode before packs, then the source's own order, trust and seeders. */
export function byBest(a: Release, b: Release): number {
	return Number(isPack(a)) - Number(isPack(b)) || compareHits(a.hit, b.hit, "seeders");
}

export function hasQuality({ hit, parsed }: Release, quality: ReleaseQuality): boolean {
	switch (quality) {
		case "all":
			return true;
		case "digital":
			return /digital/i.test(hit.title);
		case "scan":
			return !/digital/i.test(hit.title);
		default:
			return parsed.resolution?.replace(/p$/, "") === quality;
	}
}

function merge(lists: ReadonlyArray<ReadonlyArray<Release>>): Array<Release> {
	const seen = new Map<string, Release>();
	for (const release of lists.flat()) if (!seen.has(release.key)) seen.set(release.key, release);
	return [...seen.values()];
}

async function ask(mode: Mode, words: string, names: SeriesNames, only: ReadonlyArray<string>, signal: AbortSignal): Promise<Array<Release>> {
	const hits = await searchCollect(mode, words, only.length > 0 ? { onlySources: only } : undefined, signal);
	signal.throwIfAborted();
	const parsed = await parseHits(hits, mode);
	return hits.flatMap((hit, index) => {
		const says = parsed[index];
		return says && isOfSeries(says, names, mode) ? [{ key: hitKey(hit, index), hit, parsed: says }] : [];
	});
}

/**
 * The releases of a series that its sources list, newest first: what a search for its name finds, and its batches.
 *
 * Why the batches are asked for apart: a source answers with its newest 75 or so, and a finished series has hundreds of single episodes in
 * front of its batches.
 *
 * `only`: the ids of the sources to ask. Empty asks all of them. The card waits for the slowest one that is asked.
 */
export function seriesReleasesOptions(detail: SeriesDetail, only: ReadonlyArray<string>) {
	const { mode, series } = detail;
	const names = namesOf(detail);
	return queryOptions({
		queryKey: [RELEASES_KEY, mode, series.seriesId, names.searches, only] as const,
		queryFn: async ({ signal }): Promise<Array<Release>> => {
			const found: Array<Array<Release>> = [];
			for (const words of names.searches) {
				// Both are asked in any case, so at once. The next name waits: it is only asked when these found nothing.
				const asked = mode === "anime" && series.episodes !== 1 ? [words, `${words} batch`] : [words];
				found.push(...(await Promise.all(asked.map((one) => ask(mode, one, names, only, signal)))));
				if (found.some((list) => list.length > 0)) break;
			}
			return merge(found);
		},
		staleTime: STALE_MS,
		retry: false,
	});
}

/**
 * What the series' own search found, for a search that builds on it.
 *
 * Trap: that search stops when the page lets go of it, and whoever waits for it is stopped too. When the page takes it up again at once (React
 * mounts everything twice in development) it runs again, but the one that waited did not: the card asked for ever.
 */
async function seriesReleases(client: QueryClient, detail: SeriesDetail, only: ReadonlyArray<string>, signal: AbortSignal): Promise<Array<Release>> {
	const options = seriesReleasesOptions(detail, only);
	try {
		return await client.fetchQuery(options);
	} catch (cause) {
		const watched = client.getQueryCache().find({ queryKey: options.queryKey })?.isActive() ?? false;
		if (!isCancelledError(cause) || signal.aborted || !watched) throw cause;
		return client.fetchQuery(options);
	}
}

/** "05", "S01E05", "5": how a release name can write one unit. */
function numberWords({ kind, number }: Pick<Unit, "kind" | "number">, season: number): Array<string> {
	const padded = Number.isInteger(number) ? String(number).padStart(2, "0") : String(number);
	switch (kind) {
		case "volume":
			return [`v${padded}`, `Vol ${number}`];
		case "chapter":
			return [String(number), `c${String(number).padStart(3, "0")}`];
		default:
			return [padded, `S${String(season).padStart(2, "0")}E${padded}`];
	}
}

/**
 * The releases that have one episode, chapter or volume in them, the best first. It looks in what the series' own search found, and asks
 * the sources for that number only when there is too little.
 *
 * @example
 * ```ts
 * const { data: releases } = useQuery(unitReleasesOptions(client, detail, unit, only));
 * ```
 */
export function unitReleasesOptions(client: QueryClient, detail: SeriesDetail, unit: Pick<Unit, "kind" | "number" | "volume">, only: ReadonlyArray<string>) {
	const own = ownReleasesOptions(client, detail, unit, only);
	const part = partOf(detail, unit);
	return queryOptions({
		queryKey: [...own.queryKey, part?.of ?? null, part?.number ?? null] as const,
		queryFn: async (): Promise<Array<Release>> => {
			if (!part) return client.fetchQuery(own);
			const there = ownReleasesOptions(client, part.detail, { ...unit, number: part.number, volume: null }, only);
			const named = (await client.fetchQuery(there)).map((release) => ({ ...release, of: part.of }));
			return merge([named, await client.fetchQuery(own)]).sort(byBest);
		},
		staleTime: STALE_MS,
		retry: false,
	});
}

/** The entry that a number belongs to on AniList, with the number it has there, when it was put into this series (D-93). */
export function partOf(detail: SeriesDetail, { kind, number }: Pick<Unit, "kind" | "number">): { detail: SeriesDetail; number: number; of: number } | null {
	const part = detail.parts
		.filter((one) => one.kind === "merge" && one.way === "into" && one.unit === kind && number >= one.first)
		.sort((a, b) => b.first - a.first)[0];
	if (!part) return null;
	const { seriesId, title, titleRomaji } = part;
	const series = { ...detail.series, seriesId, title, titleRomaji, titleEnglish: title, titleNative: null, episodes: null, chapters: null };
	return { detail: { ...detail, series, synonyms: [], parts: [] }, number: number - part.first + part.there, of: seriesId };
}

function ownReleasesOptions(client: QueryClient, detail: SeriesDetail, unit: Pick<Unit, "kind" | "number" | "volume">, only: ReadonlyArray<string>) {
	const { mode, series } = detail;
	const names = namesOf(detail);
	const alone = (series.episodes ?? series.chapters ?? 0) === 1;
	return queryOptions({
		queryKey: [RELEASES_KEY, mode, series.seriesId, names.searches, only, unit.kind, unit.number, unit.volume] as const,
		queryFn: async ({ signal }): Promise<Array<Release>> => {
			const fits = (list: ReadonlyArray<Release>): Array<Release> => list.filter((release) => covers(release, unit, alone));
			let found = fits(await seriesReleases(client, detail, only, signal));
			if (alone) return found.sort(byBest);
			for (const words of names.searches)
				for (const number of numberWords(unit, names.season)) {
					if (found.filter((release) => !isPack(release)).length >= ENOUGH) return found.sort(byBest);
					found = merge([found, fits(await ask(mode, `${words} ${number}`, names, only, signal))]);
				}
			return found.sort(byBest);
		},
		staleTime: STALE_MS,
		retry: false,
	});
}
