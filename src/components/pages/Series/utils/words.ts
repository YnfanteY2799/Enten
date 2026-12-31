import type { Unit, UnitKind } from "@/api/Library/index.ts";
import type { NextAiring, SeriesCard } from "@/api/Search/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";
import type { Fresh } from "./unitFresh.ts";

type Words = Pick<IntlState, "t" | "intl">;

const DAY_MS = 86_400_000;

/** "Episode 28", "Chapter 172", "Volume 3". */
export function unitLabel({ kind, number }: { kind: UnitKind; number: number }, t: IntlState["t"]): string {
	return t("series.unit", { kind, n: number });
}

/** "Fall 2023", or the year alone. */
export function seasonText({ season, year }: SeriesCard, t: IntlState["t"]): string | null {
	if (year === null) return null;
	return season ? t("series.season", { season, year }) : String(year);
}

/** "28 episodes · 24 min each", "178 chapters · 20 volumes". */
export function lengthText({ episodes, chapters, volumes }: SeriesCard, mode: Mode, minutes: number | null, t: IntlState["t"]): string {
	const parts =
		mode === "anime"
			? [episodes !== null && t("series.episodes", { count: episodes }), minutes !== null && t("series.each", { n: minutes })]
			: [chapters !== null && t("series.chapters", { count: chapters }), volumes !== null && t("series.volumes", { count: volumes })];
	return parts.filter(Boolean).join(" · ");
}

/** How long most of its episodes are, in minutes. */
export function usualMinutes(units: ReadonlyArray<Unit>): number | null {
	const lengths = units.flatMap(({ durationS }) => (durationS ? [Math.round(durationS / 60)] : [])).sort((a, b) => a - b);
	return lengths[Math.floor(lengths.length / 2)] ?? null;
}

/** "Fri 23:00" within a week, else "14 Nov". */
export function whenText(at: number, { intl }: Words): string {
	const near = Math.abs(at - Date.now()) < 6 * DAY_MS && at > Date.now();
	return intl.formatDate(at, near ? { weekday: "short", hour: "2-digit", minute: "2-digit" } : dateParts(at));
}

/** [`whenText`] of what is still to come: "about Fri 23:00" when nobody said it. */
export function nextWhen({ at, about }: Pick<NextAiring, "at" | "about">, words: Words): string {
	const when = whenText(at, words);
	return about ? words.t("time.about", { when }) : when;
}

/** The year only when it is not this one. */
export function dateParts(at: number): Intl.DateTimeFormatOptions {
	const same = new Date(at).getFullYear() === new Date().getFullYear();
	return { day: "numeric", month: "short", ...(same ? {} : { year: "numeric" }) };
}

/**
 * When it came out and how long it is: "14 Nov · 24 min". One that is still to come has its date on its badge. With `fresh`, what was last new about
 * it takes the place of the date: "Arrived 14 Nov".
 */
export function unitFacts(unit: Unit, words: Words, fresh?: Fresh): string {
	const { airedAt, durationS, state } = unit;
	return [
		fresh && words.t(`series.fresh.${fresh.how}`, { when: whenText(fresh.at, words) }),
		!fresh && airedAt !== null && state !== "upcoming" && whenText(airedAt, words),
		durationS !== null && durationS > 0 && words.t("series.minutes", { n: Math.round(durationS / 60) }),
	]
		.filter(Boolean)
		.join(" · ");
}
