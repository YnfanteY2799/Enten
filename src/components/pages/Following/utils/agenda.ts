import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { unitTag, upcoming } from "@/components/pages/Home/utils/words.ts";
import { countdownText } from "@/utils/functions/countdown.ts";

import type { CalendarItem, NextOut } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

type Words = Pick<IntlState, "t" | "intl">;

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

/** From Sunday, as `getDay` counts. */
const MARKS = ["日", "月", "火", "水", "木", "金", "土"] as const;

export const dayMark = (at: number): string => MARKS[new Date(at).getDay()] ?? "";

/** Midnight of the day `plus` days after the one of `at`. By the calendar, since a day can have 23 or 25 hours. */
export function startOfDay(at: number, plus = 0): number {
	const day = new Date(at);
	return new Date(day.getFullYear(), day.getMonth(), day.getDate() + plus).getTime();
}

/** Midnight of the Monday `weeks` weeks after the week of `at`. */
export function weekStart(at: number, weeks = 0): number {
	return startOfDay(at, weeks * 7 - ((new Date(at).getDay() + 6) % 7));
}

export type AgendaDay = { start: number; items: Array<CalendarItem> };

/** The items by day, for `count` days from `start`. */
export function daysOf(items: ReadonlyArray<CalendarItem>, start: number, count = 7): Array<AgendaDay> {
	return Array.from({ length: count }, (_, index) => {
		const [from, to] = [startOfDay(start, index), startOfDay(start, index + 1)];
		return { start: from, items: items.filter(({ next }) => next.at >= from && next.at < to) };
	});
}

/** One that is only worked out and should have come by now. */
export const isLate = ({ about, at }: NextOut, now: number): boolean => about && at <= now;

/** "E29", or nothing when nobody says which one. */
export const tagOf = ({ number, kind }: NextOut, mode: Mode): string | null =>
	number === null ? null : unitTag(number, mode, kind === "volume" ? "volume" : undefined);

/** The day and the hour: "Fri 23:00", "about Fri 23:00", "any time now". */
export function whenText(next: NextOut, { t, intl }: Words, now: number): string {
	if (isLate(next, now)) return t("time.anyTime");
	const when = upcoming(next.at, intl, now);
	return next.about ? t("time.about", { when }) : when;
}

/** The hour alone, under a day that is named. */
export function hourText(next: NextOut, { t, intl }: Words, now: number): string {
	if (isLate(next, now)) return t("time.anyTime");
	const when = intl.formatTime(next.at, { hour: "2-digit", minute: "2-digit" });
	return next.about ? t("time.about", { when }) : when;
}

/** "1 day 2 hr", until it comes. */
export function leftText(next: NextOut, { t, intl }: Words, now: number): string {
	return next.at <= now ? t("time.anyTime") : countdownText(next.at - now, intl);
}

/** Its releases, on the page of its series. What has no page yet is looked up by the name that release groups use. */
export function releasesPath({ seriesId, title, titleRomaji }: SeriesCard, number: number | null): string {
	if (seriesId !== null) return seriesPath(seriesId, number ?? undefined);
	return `/Search?q=${encodeURIComponent([titleRomaji ?? title, number === null ? "" : String(number).padStart(2, "0")].join(" ").trim())}`;
}
