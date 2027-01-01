import { runningOf } from "./finish.ts";
import { shelfProgress } from "./shelf.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

/** Choices of one kind: `true` is *with*, `false` is *without*. What is not in it does not matter. */
export type Picks = Readonly<Record<string, boolean>>;

/** The filters that are made of choices, by their name in the address. */
export const PICK_KEYS = ["genre", "tag", "cat", "season", "len", "far", "mine", "format", "by", "res", "mark"] as const;
export type PickKey = (typeof PICK_KEYS)[number];

export type ShelfFilter = Readonly<Record<PickKey, Picks>> & {
	/** What is typed in *Find*: a title, a tag or something in a note. */
	query: string;
	/** From and to, both in. */
	years: readonly [from: number, to: number] | null;
	/** Yours, out of 10: at least this. 0 is off. */
	yours: number;
	/** AniList's, out of 100: at least this. 0 is off. */
	score: number;
};

/** The drawers of the strip, in their order, with what each one holds. */
export const DRAWERS = {
	genre: ["genre"],
	tag: ["tag"],
	/** By the id of a category, so a shelf keeps it when its name changes. */
	cat: ["cat"],
	year: ["years", "season"],
	length: ["len"],
	stage: ["far"],
	mine: ["mine"],
	maker: ["format", "by"],
	/** What its files are, as far as Enten looked (D-93). */
	file: ["res", "mark"],
	score: ["yours", "score"],
} as const satisfies Record<string, ReadonlyArray<keyof ShelfFilter>>;
export type DrawerKey = keyof typeof DRAWERS;
export const DRAWER_KEYS = Object.keys(DRAWERS) as ReadonlyArray<DrawerKey>;

export const NO_FILTER: ShelfFilter = {
	query: "",
	genre: {},
	tag: {},
	cat: {},
	years: null,
	season: {},
	len: {},
	far: {},
	mine: {},
	format: {},
	by: {},
	res: {},
	mark: {},
	yours: 0,
	score: 0,
};

export const SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"] as const;

/** Longer than this without opening it, and it is cold. */
const COLD_MS = 90 * 86_400_000;
/** From here on a series is *nearly done*. */
export const NEARLY = 0.85;

/** How long a series is. One without a known length has no end yet. */
export const LENGTHS = {
	short: ({ totalUnits }) => totalUnits !== null && totalUnits <= 13,
	season: ({ totalUnits }) => totalUnits !== null && totalUnits > 13 && totalUnits <= 26,
	long: ({ totalUnits }) => totalUnits !== null && totalUnits > 26 && totalUnits <= 100,
	epic: ({ totalUnits }) => totalUnits === null || totalUnits > 100,
} as const satisfies Record<string, (item: LibraryItem) => boolean>;
export type LengthKey = keyof typeof LENGTHS;

/** Where in it you are. Every series is on one of the first four. */
export type StageKey = "fresh" | "going" | "near" | "done";

export function stageOf(item: LibraryItem): StageKey {
	const along = shelfProgress(item);
	if (item.status === "completed" || along === 1) return "done";
	if (item.done === 0 && !item.next?.fraction) return "fresh";
	return along !== null && along >= NEARLY ? "near" : "going";
}

function isCold(item: LibraryItem): boolean {
	const stage = stageOf(item);
	return stage !== "done" && stage !== "fresh" && Date.now() - (item.lastActivityAt ?? item.addedAt) > COLD_MS;
}

export const STAGES = {
	fresh: (item) => stageOf(item) === "fresh",
	going: (item) => stageOf(item) === "going",
	near: (item) => stageOf(item) === "near",
	done: (item) => stageOf(item) === "done",
	cold: isCold,
} as const satisfies Record<string, (item: LibraryItem) => boolean>;

export const MINE = {
	unwatched: ({ waiting }) => waiting > 0,
	here: ({ onDisk }) => onDisk > 0,
	nothing: ({ onDisk }) => onDisk === 0,
	/** Numbers left out in the middle (D-93). */
	gaps: ({ gaps }) => gaps.length > 0,
	/** Watched or read, and its file still here. */
	seen: ({ onDisk, waiting }) => onDisk > waiting,
	shared: ({ shares }) => shares.length > 0,
	favorite: ({ favorite }) => favorite !== null,
	unscored: ({ score }) => score === null,
	untagged: ({ tags }) => tags.length === 0,
	airing: ({ airing }) => airing === "RELEASING",
	/** A date to finish it by, which counts now. */
	dated: (item) => runningOf(item) !== null,
} as const satisfies Record<string, (item: LibraryItem) => boolean>;
export type MineKey = keyof typeof MINE;

/** The picture of most of its files, and what else they are. */
export const PICTURES = ["2160p", "1080p", "720p", "sd"] as const;
export const VOICES = ["dual", "dub", "softsubs", "hardsubs"] as const;
export const CODECS = ["hevc", "av1", "hdr", "10bit"] as const;

function same(a: string, b: string): boolean {
	return a.toLowerCase() === b.toLowerCase();
}

/** Without accents or capitals, so "Pokemon" finds "Pokémon". */
export function plain(text: string): string {
	return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Whether a series has one choice. */
const HAS: Record<PickKey, (item: LibraryItem, value: string) => boolean> = {
	genre: (item, value) => item.genres.some((genre) => same(genre, value)),
	tag: (item, value) => item.tags.some((tag) => same(tag, value)),
	cat: (item, value) => item.categories.some(({ id }) => String(id) === value),
	season: (item, value) => item.season === value,
	len: (item, value) => LENGTHS[value as LengthKey]?.(item) ?? false,
	far: (item, value) => STAGES[value as keyof typeof STAGES]?.(item) ?? false,
	mine: (item, value) => MINE[value as MineKey]?.(item) ?? false,
	format: (item, value) => item.format === value,
	res: ({ marks }, value) => marks.includes(value),
	mark: ({ marks }, value) => marks.includes(value),
	by: (item, value) => item.studio !== null && same(item.studio, value),
};

export function hasPick(item: LibraryItem, key: PickKey, value: string): boolean {
	return HAS[key](item, value);
}

/** All of these have to fit. Of the other kinds one is enough: nothing is a film and a series at once. */
const EVERY: ReadonlySet<PickKey> = new Set(["genre", "tag", "cat", "mine", "mark"]);

/** Whether a series can have several of these at once. */
export function isWithOthers(key: PickKey): boolean {
	return EVERY.has(key);
}

function fitsPicks(item: LibraryItem, key: PickKey, picks: Picks): boolean {
	const entries = Object.entries(picks);
	if (entries.length === 0) return true;
	const wanted = entries.filter(([, on]) => on);
	if (entries.some(([value, on]) => !on && HAS[key](item, value))) return false;
	const has = ([value]: [string, boolean]): boolean => HAS[key](item, value);
	return wanted.length === 0 || (EVERY.has(key) ? wanted.every(has) : wanted.some(has));
}

/** Every word has to be somewhere in its titles, or in the user's tags or note. */
function names(item: LibraryItem, query: string): boolean {
	if (query.trim() === "") return true;
	const { title, titleUser, titleEnglish, titleRomaji, titleNative, tags, note } = item;
	const all: string = plain([title, titleUser, titleEnglish, titleRomaji, titleNative, note, ...tags].filter(Boolean).join("\n"));
	return plain(query)
		.split(/\s+/)
		.every((word) => all.includes(word));
}

function fits(item: LibraryItem, filter: ShelfFilter, key: keyof ShelfFilter): boolean {
	switch (key) {
		case "query":
			return names(item, filter.query);
		case "years":
			return filter.years === null || (item.year !== null && item.year >= filter.years[0] && item.year <= filter.years[1]);
		case "yours":
			return filter.yours === 0 || (item.score ?? 0) >= filter.yours;
		case "score":
			return filter.score === 0 || (item.averageScore ?? 0) >= filter.score;
		default:
			return fitsPicks(item, key, filter[key]);
	}
}

const PARTS = Object.keys(NO_FILTER) as ReadonlyArray<keyof ShelfFilter>;

function isOn(filter: ShelfFilter, key: keyof ShelfFilter): boolean {
	switch (key) {
		case "query":
			return filter.query.trim() !== "";
		case "years":
			return filter.years !== null;
		case "yours":
		case "score":
			return filter[key] > 0;
		default:
			return Object.keys(filter[key]).length > 0;
	}
}

export function isFiltered(filter: ShelfFilter): boolean {
	return PARTS.some((key) => isOn(filter, key));
}

/** How many choices are in it, without the words of *Find*. */
export function countPicks(filter: ShelfFilter): number {
	const picks = PICK_KEYS.reduce((sum, key) => sum + Object.keys(filter[key]).length, 0);
	return picks + Number(filter.years !== null) + Number(filter.yours > 0) + Number(filter.score > 0);
}

/** Whether a drawer is set to something. */
export function isDrawerSet(filter: ShelfFilter, drawer: DrawerKey): boolean {
	return DRAWERS[drawer].some((key) => isOn(filter, key));
}

/** The filter with one drawer emptied. */
export function emptied(drawer: DrawerKey): Partial<ShelfFilter> {
	return Object.fromEntries(DRAWERS[drawer].map((key) => [key, NO_FILTER[key]]));
}

/** `skip`: a filter that does not count, so that its own choices can say what each would leave. */
export function filterShelf(items: ReadonlyArray<LibraryItem>, filter: ShelfFilter, skip?: keyof ShelfFilter): ReadonlyArray<LibraryItem> {
	const on = PARTS.filter((key) => key !== skip && isOn(filter, key));
	return on.length === 0 ? items : items.filter((item) => on.every((key) => fits(item, filter, key)));
}

/** Left out by *AniList's score* only because AniList was not asked yet, or has no score. */
export function countUnscored(items: ReadonlyArray<LibraryItem>, filter: ShelfFilter): number {
	return filter.score === 0 ? 0 : filterShelf(items, filter, "score").filter(({ averageScore }) => averageScore === null).length;
}

/** With, then without, then nothing. */
export function pressed(picks: Picks, value: string): Picks {
	const key = Object.keys(picks).find((one) => same(one, value)) ?? value;
	const { [key]: now, ...rest } = picks;
	if (now === undefined) return { ...picks, [value]: true };
	return now ? { ...picks, [key]: false } : rest;
}

export function pickState(picks: Picks, value: string): boolean | null {
	const key = Object.keys(picks).find((one) => same(one, value));
	return key === undefined ? null : (picks[key] ?? null);
}

/** Every word there is in the library, the most used first. Two that only differ in capitals are one. */
export function countWords(words: ReadonlyArray<string>): Array<{ value: string; count: number }> {
	const seen = new Map<string, { value: string; count: number }>();
	for (const word of words) {
		const entry = seen.get(word.toLowerCase());
		if (entry) entry.count += 1;
		else seen.set(word.toLowerCase(), { value: word, count: 1 });
	}
	return [...seen.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

// In the address

/** A comma in a tag must not make two of it, and a minus at its start is not *without*. */
function encode(value: string): string {
	return value.replace(/%/g, "%25").replace(/,/g, "%2C").replace(/^-/, "%2D");
}

function decode(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/** Choices with a name of their own. An address can say anything, and these have to be one of them. */
const KNOWN: Partial<Record<PickKey, ReadonlySet<string>>> = {
	season: new Set(SEASONS),
	len: new Set(Object.keys(LENGTHS)),
	far: new Set(Object.keys(STAGES)),
	mine: new Set(Object.keys(MINE)),
	res: new Set(PICTURES),
	mark: new Set([...VOICES, ...CODECS]),
};

function readPicks(raw: string | null, key: PickKey): Picks {
	const words = (raw ?? "").split(",").filter((word) => word !== "" && word !== "-");
	const picks = words.map((word): [string, boolean] => (word.startsWith("-") ? [decode(word.slice(1)), false] : [decode(word), true]));
	const known = KNOWN[key];
	return Object.fromEntries(known ? picks.filter(([value]) => known.has(value)) : picks);
}

function readNumber(raw: string | null, most: number): number {
	const value = Number(raw);
	return Number.isInteger(value) && value > 0 && value <= most ? value : 0;
}

function readYears(raw: string | null): ShelfFilter["years"] {
	const found = /^(\d{4})(?:-(\d{4}))?$/.exec(raw ?? "");
	if (!found) return null;
	const [from, to] = [Number(found[1]), Number(found[2] ?? found[1])];
	return [Math.min(from, to), Math.max(from, to)];
}

/** The filter in the address, or in one of the user's own shelves: `?q= &genre=Drama,-Horror &cat=3 &year=2010-2019 &len=short &score=80`. */
export function readFilter(params: URLSearchParams): ShelfFilter {
	const picks = Object.fromEntries(PICK_KEYS.map((key) => [key, readPicks(params.get(key), key)])) as Record<PickKey, Picks>;
	return {
		...picks,
		query: params.get("q") ?? "",
		years: readYears(params.get("year")),
		yours: readNumber(params.get("yours"), 10),
		score: readNumber(params.get("score"), 100),
	};
}

/** What of the filter changes, as address parameters. */
export function writeFilter(next: Partial<ShelfFilter>): Record<string, string | null> {
	const out: Record<string, string | null> = {};
	if (next.query !== undefined) out.q = next.query.trim() === "" ? null : next.query;
	if (next.years !== undefined) out.year = next.years && (next.years[0] === next.years[1] ? String(next.years[0]) : next.years.join("-"));
	if (next.yours !== undefined) out.yours = next.yours > 0 ? String(next.yours) : null;
	if (next.score !== undefined) out.score = next.score > 0 ? String(next.score) : null;
	for (const key of PICK_KEYS) {
		const picks = next[key];
		if (!picks) continue;
		const words = Object.entries(picks).map(([value, on]) => `${on ? "" : "-"}${encode(value)}`);
		out[key] = words.length === 0 ? null : words.join(",");
	}
	return out;
}

/** The whole filter as one text, for a shelf of one's own. `tab`: the shelf it narrows, when that is not *All*. */
export function filterText(filter: ShelfFilter, tab: string | null): string {
	const entries = Object.entries({ tab, ...writeFilter(filter) }).filter((entry): entry is [string, string] => entry[1] !== null);
	return new URLSearchParams(entries).toString();
}
