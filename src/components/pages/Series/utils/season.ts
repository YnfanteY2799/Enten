import { fileName, languageOf, wholePairs } from "./subtitles.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { parseTitle } from "@/api/Parse/index.ts";

import type { NewSubtitle, Unit } from "@/api/Library/index.ts";

/** A subtitle that was picked, and the episode it is for. `null`: nobody knows yet, and it stays out. */
export type SubtitlePick = NewSubtitle & {
	unitId: number | null;
	/** The episode its name says, when that one has no video here. */
	notHere?: number;
};

/** What the name of a file says: which episode, and whether it is a special. `null` when it says none, or several. */
type Said = { number: number | null; special: boolean };

/** `03.srt`, `03 - The Hunt.srt`: all it says is a number, which is no release name. */
const ONLY_NUMBER = /^(\d{1,4})(?!\d|p\b)/;

/** The one number that stands by itself in a name such as `frieren 03 english signs.srt`. Not the one of a season, and `null` for two of them. */
export function looseNumber(name: string): number | null {
	const words = name.replace(/\.[^.]+$/, "").replace(/\[[^\]]*\]|\([^)]*\)|_/g, " ");
	const found = [...words.matchAll(/(?<!\w|\d\.|(?:season|temporada|part|parte|cour|vol)[ .]?)\d{1,3}(?!\w|\.\d)/gi)];
	return found.length === 1 ? Number(found[0][0]) : null;
}

/** `has`: whether the series counts to a number. A loose one is only believed when it does, because it can be part of the title. */
async function said(path: string, has: (number: number) => boolean): Promise<Said> {
	const name = fileName(path);
	const parsed = isTauriRuntime() ? await parseTitle(name, "anime").catch(() => null) : null;
	const { start, end } = parsed?.episodes ?? {};
	const alone = ONLY_NUMBER.exec(name)?.[1];
	if (start !== undefined) return { number: start === end ? start : null, special: parsed?.season === 0 };
	const loose = looseNumber(name);
	const number = alone !== undefined ? Number(alone) : loose !== null && has(loose) ? loose : null;
	return { number, special: parsed?.season === 0 };
}

/**
 * Finds the episode of each file by the number in its name. When one of them has a number the series does not count to (a second season whose
 * files go on from the first one), the numbers in the names of the videos decide instead. The ones without an episode come first.
 *
 * @example
 * ```ts
 * const picks = await matchSubtitles(paths, [...units, ...specials]);
 * ```
 */
export async function matchSubtitles(paths: ReadonlyArray<string>, units: ReadonlyArray<Unit>): Promise<ReadonlyArray<SubtitlePick>> {
	const there = units.filter(({ file }) => file && !file.missing);
	const byNumber = (list: ReadonlyArray<Unit>, number: number | null): Unit | undefined => list.find((unit) => unit.number === number);

	const usual = units.filter(({ kind }) => kind !== "special");
	const has = (number: number): boolean => byNumber(usual, number) !== undefined;
	const names = await Promise.all(wholePairs(paths).map(async (path) => ({ path, ...(await said(path, has)) })));
	const counts = names.every(({ number, special }) => number === null || special || has(number));
	const videos = counts ? [] : await Promise.all(there.map(async (unit) => ({ unit, ...(await said(unit.file?.path ?? "", has)) })));

	const unitOf = ({ number, special }: Said): Unit | undefined => {
		if (number === null) return undefined;
		if (special)
			return byNumber(
				there.filter(({ kind }) => kind === "special"),
				number,
			);
		if (counts)
			return byNumber(
				there.filter(({ kind }) => kind !== "special"),
				number,
			);
		return videos.find((video) => video.number === number && video.special === special)?.unit;
	};
	const found = names.map((name) => {
		const unit = unitOf(name);
		return { path: name.path, unit, notHere: unit || name.special || !counts ? undefined : (name.number ?? undefined) };
	});
	const place = (unit: Unit | undefined): number => (unit ? there.indexOf(unit) : -1);
	return found
		.sort((a, b) => place(a.unit) - place(b.unit) || a.path.localeCompare(b.path))
		.map(({ path, unit, notHere }) => ({ path, lang: languageOf(path), unitId: unit?.id ?? null, notHere }));
}
