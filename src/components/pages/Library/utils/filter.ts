import type { LibraryItem } from "@/api/Library/index.ts";

/** The questions with a yes or a no, in the order the filter asks them. */
export const FILTER_FLAGS = ["unwatched", "here", "airing"] as const;
export type FilterFlag = (typeof FILTER_FLAGS)[number];

export type ShelfFilter = {
	/** What is typed in *Find in your library*. */
	query: string;
	flags: ReadonlyArray<FilterFlag>;
	/** One of these. */
	formats: ReadonlyArray<string>;
	/** Genres and the user's own tags: all of these. */
	tags: ReadonlyArray<string>;
};

export type FilterOption = { value: string; count: number };

const FLAG: Record<FilterFlag, (item: LibraryItem) => boolean> = {
	unwatched: (item) => item.waiting > 0,
	here: (item) => item.onDisk > 0,
	airing: (item) => item.airing === "RELEASING",
};

function same(a: string, b: string): boolean {
	return a.toLowerCase() === b.toLowerCase();
}

/** Without accents or capitals, so "Pokemon" finds "Pokémon". */
function plain(text: string): string {
	return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

function readList(raw: string | null): Array<string> {
	return (raw ?? "")
		.split(",")
		.map((part) => {
			try {
				return decodeURIComponent(part);
			} catch {
				return part;
			}
		})
		.filter(Boolean);
}

/** A comma in a tag must not make two of it. */
function writeList(values: ReadonlyArray<string>): string | null {
	return values.length === 0 ? null : values.map((value) => value.replace(/%/g, "%25").replace(/,/g, "%2C")).join(",");
}

/** The filter in the address: `?q= &show=unwatched,here &format=TV &tag=Drama`. */
export function readFilter(params: URLSearchParams): ShelfFilter {
	const shown = readList(params.get("show"));
	return {
		query: params.get("q") ?? "",
		flags: FILTER_FLAGS.filter((flag) => shown.includes(flag)),
		formats: readList(params.get("format")),
		tags: readList(params.get("tag")),
	};
}

/** What of the filter changes, as address parameters. */
export function writeFilter({ query, flags, formats, tags }: Partial<ShelfFilter>): Record<string, string | null> {
	return {
		...(query !== undefined && { q: query === "" ? null : query }),
		...(flags && { show: writeList(flags) }),
		...(formats && { format: writeList(formats) }),
		...(tags && { tag: writeList(tags) }),
	};
}

export const NO_FILTER: ShelfFilter = { query: "", flags: [], formats: [], tags: [] };

/** How many choices are on, without the words. */
export function countFilter({ flags, formats, tags }: ShelfFilter): number {
	return flags.length + formats.length + tags.length;
}

export function isFiltered(filter: ShelfFilter): boolean {
	return filter.query.trim() !== "" || countFilter(filter) > 0;
}

/** Every word has to be somewhere in its titles or in the user's tags. */
function names(item: LibraryItem, query: string): boolean {
	const { title, titleUser, titleEnglish, titleRomaji, titleNative, tags } = item;
	const all = plain([title, titleUser, titleEnglish, titleRomaji, titleNative, ...tags].filter(Boolean).join("\n"));
	return plain(query)
		.split(/\s+/)
		.every((word) => all.includes(word));
}

export function filterShelf(items: ReadonlyArray<LibraryItem>, filter: ShelfFilter): ReadonlyArray<LibraryItem> {
	if (!isFiltered(filter)) return items;
	const { query, flags, formats, tags } = filter;
	return items.filter(
		(item) =>
			flags.every((flag) => FLAG[flag](item)) &&
			(formats.length === 0 || formats.some((format) => format === item.format)) &&
			tags.every((tag) => [...item.genres, ...item.tags].some((word) => same(word, tag))) &&
			names(item, query),
	);
}

/** Puts a choice in the list, or takes it out. */
export function toggled<T extends string>(values: ReadonlyArray<T>, value: T): Array<T> {
	return values.some((one) => same(one, value)) ? values.filter((one) => !same(one, value)) : [...values, value];
}

function counted(words: ReadonlyArray<string>): Array<FilterOption> {
	const seen = new Map<string, FilterOption>();
	for (const word of words) {
		const key = word.toLowerCase();
		const entry = seen.get(key);
		if (entry) entry.count += 1;
		else seen.set(key, { value: word, count: 1 });
	}
	return [...seen.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** The user's own tags in the library, the most used first. */
export function tagsOf(items: ReadonlyArray<LibraryItem>): Array<FilterOption> {
	return counted(items.flatMap((item) => item.tags));
}

/** What there is to choose, with how many series have it. */
export function filterOptions(items: ReadonlyArray<LibraryItem>): {
	flags: Record<FilterFlag, number>;
	formats: Array<FilterOption>;
	genres: Array<FilterOption>;
	tags: Array<FilterOption>;
} {
	const many = (flag: FilterFlag): number => items.filter(FLAG[flag]).length;
	return {
		flags: { unwatched: many("unwatched"), here: many("here"), airing: many("airing") },
		formats: counted(items.flatMap((item) => item.format ?? [])),
		genres: counted(items.flatMap((item) => item.genres)),
		tags: tagsOf(items),
	};
}
