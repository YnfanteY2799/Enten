import { clockText } from "@/components/session/utils/players.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { runningOf } from "./finish.ts";

import type { LibraryItem, NextUnit } from "@/api/Library/index.ts";
import type { Fit } from "./evening.ts";
import type { Rate } from "./finish.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

type Words = Pick<IntlState, "t" | "intl">;

/** `E28`, `Ch 172`, `Vol 3`: as the prototype writes units on the shelf. Of another series that comes in between, its name (and `E2` after the first). */
export function unitName({ kind, number, of }: Pick<NextUnit, "kind" | "number"> & Partial<Pick<NextUnit, "of">>, t: IntlState["t"]): string {
	const unit = t(`library.unit.${kind}`, { n: number });
	if (!of) return unit;
	return number > 1 ? `${of.title} ${unit}` : of.title;
}

/** The button that opens it: "Watch E28", "Resume E28 at 12:30". */
export function watchText(next: NextUnit, t: IntlState["t"]): string {
	const unit = unitName(next, t);
	return next.positionS !== null && next.positionS >= 5 ? t("player.resume", { unit, at: clockText(next.positionS) }) : t("player.watch", { unit });
}

/** What goes on with it: "Resume E28 at 12:30", "Read Ch. 12", "Find E28". */
export function goOnText(kind: "play" | "read" | "find", next: NextUnit, t: IntlState["t"]): string {
	if (kind === "play") return watchText(next, t);
	return t(kind === "read" ? "reader.read" : "library.hero.find", { unit: unitName(next, t) });
}

/** "48 min", "1 h 36 min". */
export function longText(minutes: number, t: IntlState["t"]): string {
	return minutes < 60 ? t("library.pick.fit.min", { minutes }) : t("library.pick.fit.hours", { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
}

/** "2 a day", "one every 3 days", and on the last of its days "4 today". */
export function rateText({ perDay, every }: Rate, days: number, t: IntlState["t"]): string {
	if (days === 1) return t("library.finish.today", { count: perDay });
	return every > 1 ? t("library.finish.every", { count: every }) : t("library.finish.daily", { count: perDay });
}

/** Where a series goes on: "Next · E28", "Start · E1", or why there is nothing to go on with. With a date to finish by, "E28 · 2 a day". */
export function nextText(item: LibraryItem, { t, intl }: Words): string {
	const { next, nextAiring, done, totalUnits, mode, status, skipped } = item;
	if (next) {
		const unit = unitName(next, t);
		const finish = runningOf(item);
		if (finish && finish.days <= 0)
			return t("library.finish.card.late", { unit, when: intl.formatDate(item.finishBy ?? 0, { day: "numeric", month: "short" }) });
		if (finish && finish.left > 0) return t("library.finish.card", { unit, rate: rateText(finish, finish.days, t) });
		if (status === "repeating") return t("library.next.again", { unit });
		return t(done === 0 && next.fraction === 0 ? "library.next.start" : "library.next.next", { unit });
	}
	if (nextAiring) {
		const near = nextAiring.at - Date.now() < 6 * 86_400_000;
		const when = intl.formatDate(nextAiring.at, near ? { weekday: "long" } : { day: "numeric", month: "short" });
		return t("library.next.airs", {
			unit: unitName({ kind: mode === "anime" ? "episode" : "chapter", number: nextAiring.unit }, t),
			when: nextAiring.about ? t("time.about", { when }) : when,
		});
	}
	if (status === "completed" || (totalUnits !== null && done + skipped >= totalUnits)) return t("library.next.finished");
	return totalUnits === null ? t("library.next.unknown") : t("library.next.length", { mode, count: totalUnits });
}

/** "E7, E10", "E7–9, E12 and 5 more". Numbers in a row are one. */
export function gapsText({ gaps, counted }: Pick<LibraryItem, "gaps" | "counted">, t: IntlState["t"], most = 3): string {
	const runs: Array<[from: number, to: number]> = [];
	for (const number of gaps) {
		const last = runs[runs.length - 1];
		if (last && last[1] === number - 1) last[1] = number;
		else runs.push([number, number]);
	}
	const shown = runs.slice(0, most);
	const named = shown.reduce((sum, [from, to]) => sum + to - from + 1, 0);
	const list = shown.map(([from, to]) => `${unitName({ kind: counted, number: from }, t)}${to > from ? `–${to}` : ""}`).join(", ");
	return named < gaps.length ? t("library.gaps.more", { list, count: gaps.length - named }) : list;
}

/** What fits in the time there is: "E17 and E18, 47 min", "E17 to E20, 1 h 36 min". */
export function fitText({ next }: Pick<LibraryItem, "next">, { count, minutes }: Fit, t: IntlState["t"]): string {
	if (!next) return "";
	const [first, last] = [unitName(next, t), unitName({ kind: next.kind, number: next.number + count - 1 }, t)];
	return t("library.pick.fit", { count, first, last, long: longText(minutes, t) });
}

/** "27/28". While the length is not known, "27 watched", or nothing before the first one. */
export function countText({ done, totalUnits, mode }: LibraryItem, t: IntlState["t"]): string {
	if (totalUnits !== null) return `${done}/${totalUnits}`;
	return done === 0 ? "" : t("library.count", { mode, count: done });
}

export function waitingText(count: number, mode: Mode, t: IntlState["t"]): string {
	return t("library.waiting", { mode, count });
}

/** "2023 · TV". */
export function factsText({ year, format }: LibraryItem, t: IntlState["t"]): string {
	return [year, format && t("library.format", { format })].filter(Boolean).join(" · ");
}

/** "Drama, Fantasy": the first two. */
export function genresText({ genres }: LibraryItem, t: IntlState["t"]): string {
	return genres
		.slice(0, 2)
		.map((genre) => genreName(genre, t))
		.join(", ");
}

/** Both, for a line of its own: "Next · E15 · Episode 14 of 25". A finished one says so once. */
export function standText(item: LibraryItem, words: Words): string {
	const next = nextText(item, words);
	const place = placeText(item, words.t);
	return next === place ? next : `${next} · ${place}`;
}

/** Where you are, in words: "Episode 18 of 24", "One left. Almost there". */
export function placeText({ done, totalUnits, mode, status, skipped }: LibraryItem, t: IntlState["t"]): string {
	const left = totalUnits === null ? null : totalUnits - done - skipped;
	if (status === "completed" || (left !== null && left <= 0)) return t("library.next.finished");
	if (done === 0) return t("library.place.unopened");
	if (left === 1) return t("library.place.last");
	return totalUnits === null ? t("library.place.at", { mode, n: done }) : t("library.place.of", { mode, n: done, total: totalUnits });
}
