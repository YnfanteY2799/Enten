import { ANY, TRUSTED, type GroupWait, type ReleasePrefs } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";

/** How long a group can be waited for, in minutes. */
export const WAITS: ReadonlyArray<number> = [0, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 4320, 10_080];

export const RESOLUTIONS: Record<Mode, ReadonlyArray<string>> = { anime: ["2160p", "1080p", "720p", "480p"], manga: ["digital", "scan"] };
export const CODECS = ["HEVC", "AVC", "AV1"] as const;
export const SUBS = ["en", "es", "es-419", "es-ES", "multi"] as const;
export const SEEDERS = ["1", "5", "10", "25", "50"] as const;
export const BATCHES = ["never", "when_behind", "prefer_finished"] as const;

/** What a series says of its own before anything is changed: nothing, and the switches as the mode has them. */
export function ownPrefs(base: ReleasePrefs, seriesId: number): ReleasePrefs {
	return {
		...base,
		seriesId,
		groups: [],
		resolution: null,
		codecInclude: null,
		codecExclude: null,
		audio: null,
		subLang: null,
		wordsIn: [],
		wordsOut: [],
		minSeeders: null,
		trustedOnly: null,
		batches: null,
		preferVolumes: null,
	};
}

/** Whether a series says nothing of its own: then no row is kept, and it follows the mode when that changes. */
export function saysNothing(prefs: ReleasePrefs, base: ReleasePrefs): boolean {
	return JSON.stringify(sorted(prefs)) === JSON.stringify(sorted(ownPrefs(base, prefs.seriesId ?? 0)));
}

function sorted(prefs: ReleasePrefs): Array<[string, unknown]> {
	return Object.entries(prefs).sort(([a], [b]) => a.localeCompare(b));
}

/** What counts in the end, as `ReleasePrefs::over` in Rust puts it together. */
export function effective(own: ReleasePrefs | null, base: ReleasePrefs): ReleasePrefs {
	if (!own) return base;
	const list = <T>(mine: Array<T>, theirs: Array<T>): Array<T> => (mine.length > 0 ? mine : theirs);
	return {
		...own,
		groups: list(own.groups, base.groups),
		resolution: own.resolution ?? base.resolution,
		codecInclude: own.codecInclude ?? base.codecInclude,
		codecExclude: own.codecExclude ?? base.codecExclude,
		audio: own.audio ?? base.audio,
		subLang: own.subLang ?? base.subLang,
		wordsIn: list(own.wordsIn, base.wordsIn),
		wordsOut: list(own.wordsOut, base.wordsOut),
		minSeeders: own.minSeeders ?? base.minSeeders,
		trustedOnly: own.trustedOnly ?? base.trustedOnly,
		batches: own.batches ?? base.batches,
		preferVolumes: own.preferVolumes ?? base.preferVolumes,
	};
}

/** Letters and digits, as the backend compares the names of groups. `*any` stays apart from a group called "any". */
export function groupKey(name: string): string {
	const plain = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
	return name.startsWith("*") ? `*${plain}` : plain;
}

/** One more at the end of the list. It never gets its turn before the one over it. */
export function withGroup(groups: ReadonlyArray<GroupWait>, name: string): Array<GroupWait> {
	const last = groups[groups.length - 1];
	const least = name === ANY || name === TRUSTED ? 360 : 30;
	return [...groups, { name, afterMin: last ? Math.max(last.afterMin, least) : 0 }];
}
