import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { sectionKey } from "./catalog.ts";

import type { HomeBlock, HomeBlockItem, HomeNote, HomeUnitKind } from "@/api/Home/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The sections whose own name says what they are about once it is known (`home.about.<type>`). */
const ABOUT: ReadonlySet<HomeBlock["type"]> = new Set(["by_genre", "because_you", "source_latest"]);

/** The name the user gave a section, or its own. `about` is the genre, seed or source it turned out to show. */
export function sectionTitle({ type, config, mode }: Pick<HomeBlock, "type" | "config" | "mode">, about: string | undefined, t: IntlState["t"]): string {
	const own = config.title?.trim();
	if (own) return own;
	if (!about || !ABOUT.has(type)) return t(sectionKey("block", type, mode));
	return t(`home.about.${type}`, { about: type === "by_genre" ? genreName(about, t) : about });
}

/** `E8`, `C8.5`, or `V3` for a volume, as Search writes units. */
export function unitTag(number: number, mode: Mode, kind?: HomeUnitKind): string {
	return `${mode === "anime" ? "E" : kind === "volume" ? "V" : "C"}${number}`;
}

/** What the play button of a card does: "Resume E17 of Frieren", or "Watch" when it was not begun. */
export function resumeLabel({ title, unit, progress }: HomeBlockItem, mode: Mode, t: IntlState["t"]): string {
	return t((progress ?? 0) > 0 ? "home.play.resumeLabel" : "home.play.watchLabel", { unit: unit ? unitTag(unit.number, mode, unit.kind) : "", title });
}

/** "2 hours ago", "yesterday", "in 3 hours". */
export function relative(at: number, intl: IntlState["intl"], now = Date.now()): string {
	const delta = at - now;
	const size = Math.abs(delta);
	const [value, unit] =
		size < HOUR
			? ([delta / MINUTE, "minute"] as const)
			: size < DAY
				? ([delta / HOUR, "hour"] as const)
				: size < 45 * DAY
					? ([delta / DAY, "day"] as const)
					: ([delta / (30 * DAY), "month"] as const);
	return intl.formatRelativeTime(Math.trunc(value), unit, { numeric: "auto" });
}

/** The hour today, the weekday this week, else the date. */
export function upcoming(at: number, intl: IntlState["intl"], now = Date.now()): string {
	const sameDay = new Date(at).toDateString() === new Date(now).toDateString();
	if (sameDay) return intl.formatTime(at, { hour: "2-digit", minute: "2-digit" });
	if (Math.abs(at - now) < 6 * DAY) return intl.formatDate(at, { weekday: "short", hour: "2-digit", minute: "2-digit" });
	return intl.formatDate(at, { day: "numeric", month: "short" });
}

/** [`upcoming`] of something still to come: "about Fri 23:00" when nobody said it. */
export function soon({ at, about }: { at: number; about: boolean }, { t, intl }: Pick<IntlState, "t" | "intl">, now = Date.now()): string {
	const when = upcoming(at, intl, now);
	return about ? t("time.about", { when }) : when;
}

/** "Today", "yesterday", else the weekday and the date. */
export function dayLabel(at: number, intl: IntlState["intl"], now = Date.now()): string {
	const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY);
	if (Math.abs(days) <= 1) return intl.formatRelativeTime(days, "day", { numeric: "auto" });
	return intl.formatDate(at, { weekday: "short", day: "numeric", month: "short" });
}

/** When it came out, comes out, was added or downloaded, in Unix milliseconds. What is not about a time has none. */
export function itemTime({ note, release }: HomeBlockItem): number | null {
	if (release) return release.publishedUnix ? release.publishedUnix * 1000 : null;
	return note && "at" in note ? note.at : null;
}

/** Why a card is in its section, in words. */
export function noteText(note: HomeNote | undefined, mode: Mode, { t, intl }: Pick<IntlState, "t" | "intl">): string | null {
	if (!note) return null;
	switch (note.kind) {
		case "paused":
			return note.minutes === null ? null : t("home.note.paused", { minutes: note.minutes });
		case "queued":
			if (!note.here) return t("home.note.queued.away");
			return note.minutes === null ? null : t("home.note.queued", { minutes: note.minutes });
		case "tonight":
			return t("home.note.tonight", { mode, count: note.count, minutes: note.minutes });
		case "left":
		case "finale":
		case "on_disk":
			return t(`home.note.${note.kind}`, { mode, count: note.count });
		case "unread":
			return note.volumes === null
				? t("home.note.unread", { mode, count: note.count })
				: t("home.note.unreadVolumes", { count: note.count, volumes: note.volumes });
		case "airs":
		case "on_air": {
			const about = note.kind === "airs" ? note.about : false;
			return [note.unit === null ? null : unitTag(note.unit, mode), soon({ at: note.at, about }, { t, intl })].filter(Boolean).join(" · ");
		}
		case "released":
			return `${unitTag(note.unit, mode)} · ${relative(note.at, intl)}`;
		case "added":
			return t("home.note.added", { when: relative(note.at, intl) });
		case "downloaded":
			return relative(note.at, intl);
		case "length":
			return [t("home.note.length", { mode, count: note.count }), note.year].filter(Boolean).join(" · ");
		case "arrived":
			return t("home.widget.days.arrived", { mode, count: note.count });
		case "missing":
			return t("home.note.missing", { mode, count: note.count });
		case "shares":
			return note.genres
				.slice(0, 3)
				.map((genre) => genreName(genre, t))
				.join(" · ");
	}
}

/** Where a card goes: its series' page. What Enten has no series for is looked up in Search, by the name release groups use. */
export function itemPath(item: HomeBlockItem): string {
	if (item.torrentId !== undefined) return `/Downloads?t=${item.torrentId}`;
	if (item.seriesId !== undefined) return seriesPath(item.seriesId);
	return `/Search?q=${encodeURIComponent(item.romaji ?? item.title)}`;
}

/** One episode or chapter of it: its releases on the series' page, or a search numbered as release groups do. */
export function unitPath(item: HomeBlockItem, unit: number): string {
	if (item.seriesId !== undefined) return seriesPath(item.seriesId, unit);
	return `/Search?q=${encodeURIComponent(`${item.romaji ?? item.title} ${String(unit).padStart(2, "0")}`)}`;
}

/** What a card's dithered print is drawn for: a download has the one it has on Downloads, and a release keeps its own in every quality. */
export function printId(item: HomeBlockItem): string {
	if (item.torrentId !== undefined) return `torrent-${item.torrentId}`;
	const [first] = item.versions ?? [];
	return itemKey(first ? { title: item.title, release: first.release } : { ...item, unitId: undefined });
}

/** One key per card. A section never lists the same download or release twice, and a series only once for each episode. */
export function itemKey(item: HomeBlockItem): string {
	if (item.torrentId !== undefined) return `torrent:${item.torrentId}`;
	if (item.seriesId !== undefined) return [`series:${item.seriesId}`, item.unitId].filter(Boolean).join(":");
	const { release } = item;
	return release ? `release:${release.infohash ?? release.magnet ?? release.torrentUrl ?? release.title}` : item.title;
}
