import { seriesKey, standInId } from "@/utils/functions/seriesRef.ts";
import type { AddGroup, UnsortedFile } from "@/api/Library/index.ts";
import type { SeriesCandidate, SeriesCard } from "@/api/Search/index.ts";
import type { PileItem } from "../parts/hero/CoverPile.tsx";
import type { TideColumn } from "../parts/hero/TideChart.tsx";
import type { IntlState } from "@/utils/i18n/types.ts";

/** The page of the files that need a series. */
export const UNSORTED_PATH = "/Library/Unsorted";

export type UnsortedGroup = {
	key: string;
	/** What the files call the series, and what a new search starts from. */
	title: string;
	season: number | null;
	files: Array<UnsortedFile>;
	candidates: Array<SeriesCandidate>;
};

/** How sure Enten is of its first suggestion. At 0.85 a file gets its series by itself (`AUTO_LINK` in Rust), unless something speaks against it. */
export type Guess = "likely" | "maybe" | "none";

export const GUESSES: ReadonlyArray<Guess> = ["likely", "maybe", "none"];

export type UnsortedOrder = "name" | "files";

/** From here on a suggestion is a likely one. */
const LIKELY = 0.75;

/** A name with a range wider than this says something else than its episodes. */
const WIDEST = 3000;

/** The folder a file is in, by name. */
export function folderOf(path: string): string {
	return path.split(/[\\/]+/).slice(-2, -1)[0] ?? "";
}

/**
 * Files with the same name and season belong together: one pick is for all of them. Not when their folders name two
 * series: then the first candidate is another one.
 */
export function groupUnsorted(files: ReadonlyArray<UnsortedFile>): Array<UnsortedGroup> {
	const groups = new Map<string, UnsortedGroup>();
	for (const entry of files) {
		const title = entry.parsed.title.trim() || entry.file.name;
		const season = entry.parsed.season ?? null;
		const guess = entry.candidates[0]?.series;
		const key = `${title.toLowerCase()}|${season ?? ""}|${guess ? seriesKey(guess) : ""}`;
		const group = groups.get(key);
		if (!group) groups.set(key, { key, title, season, files: [entry], candidates: entry.candidates });
		else group.files.push(entry);
	}
	return [...groups.values()].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
}

/** What a group is known by while the page is open. Not its key: that one changes when AniList answers, and an open row would close. */
export function idOf({ files }: UnsortedGroup): number {
	return files[0]?.file.id ?? 0;
}

/** The name, with its season when that says more: "Oshi no Ko, season 2". */
export function calledOf({ title, season }: UnsortedGroup, t: IntlState["t"]): string {
	return season !== null && season > 1 ? t("library.unsorted.season", { title, n: season }) : title;
}

export function guessOf({ candidates }: UnsortedGroup): Guess {
	const [first] = candidates;
	if (!first) return "none";
	return first.confidence >= LIKELY ? "likely" : "maybe";
}

export function bytesOf(groups: ReadonlyArray<UnsortedGroup>): number {
	return groups.reduce((sum, { files }) => sum + files.reduce((all, { file }) => all + file.bytes, 0), 0);
}

export function filesOf(groups: ReadonlyArray<UnsortedGroup>): number {
	return groups.reduce((sum, { files }) => sum + files.length, 0);
}

/** The episodes, chapters or volumes the names say, for `unitsText`. A chapter counts as that, whatever volume it is in. */
export function unitsOf({ files }: UnsortedGroup): AddGroup["units"] {
	return files.flatMap(({ parsed: { episodes, chapters, volumes } }) => {
		const kind = episodes ? "episode" : chapters ? "chapter" : "volume";
		const range = episodes ?? chapters ?? volumes;
		if (!range || range.end - range.start > WIDEST) return [];
		const numbers = Array.from({ length: Math.floor(range.end - range.start) + 1 }, (_, step) => range.start + step);
		return numbers.map((number) => ({ kind, number, have: false }) as const);
	});
}

/** The ones a search finds, by their name, their files, or the series they could be. */
export function findUnsorted(groups: ReadonlyArray<UnsortedGroup>, query: string): ReadonlyArray<UnsortedGroup> {
	const wanted = query.trim().toLowerCase();
	if (wanted === "") return groups;
	return groups.filter(
		({ title, files, candidates }) =>
			title.toLowerCase().includes(wanted) ||
			files.some(({ file }) => file.path.toLowerCase().includes(wanted)) ||
			(candidates[0]?.series.title.toLowerCase().includes(wanted) ?? false),
	);
}

export function sortUnsorted(groups: ReadonlyArray<UnsortedGroup>, order: UnsortedOrder): ReadonlyArray<UnsortedGroup> {
	return order === "name" ? groups : [...groups].sort((a, b) => b.files.length - a.files.length);
}

/** Every series that some names could be, each once, the best guess of each name first. */
export function candidatesOf(groups: ReadonlyArray<UnsortedGroup>): ReadonlyArray<SeriesCandidate> {
	const all = [...groups.flatMap(({ candidates }) => candidates.slice(0, 1)), ...groups.flatMap(({ candidates }) => candidates.slice(1))];
	return all.filter(({ series }, index) => all.findIndex((one) => seriesKey(one.series) === seriesKey(series)) === index);
}

/** A suggestion as the hero draws a cover. It has no row in the library yet, so the tracker's number stands in for it. */
function coverOf(series: SeriesCard): PileItem {
	const { title, titleNative, cover, banner, coverColor } = series;
	return { seriesId: standInId(series), title, titleNative, cover, banner, coverColor };
}

/** The water of the hero: how many names have a likely suggestion, a possible one, or none. */
export function guessColumns(
	groups: ReadonlyArray<UnsortedGroup>,
	picked: Guess | null,
	onPick: (guess: Guess) => void,
	t: IntlState["t"],
): ReadonlyArray<TideColumn> {
	const parts = GUESSES.map((guess) => ({ guess, own: groups.filter((group) => guessOf(group) === guess) }));
	const most = Math.max(1, ...parts.map(({ own }) => own.length));
	return parts.map(({ guess, own }) => {
		const name = t(`library.unsorted.guess.${guess}`);
		return {
			key: guess,
			name,
			on: guess === picked,
			empty: own.length === 0,
			figure: String(own.length),
			level: own.length / most,
			onPress: () => onPick(guess),
			label: t("library.unsorted.guess.show", { name, count: own.length }),
			items: [...new Map(own.flatMap(({ candidates }) => candidates.slice(0, 1)).map(({ series }) => [seriesKey(series), coverOf(series)])).values()],
		};
	});
}
