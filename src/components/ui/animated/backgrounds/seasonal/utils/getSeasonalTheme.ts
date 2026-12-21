import { ENTEN_PALETTES, isEntenPalette, PALETTE_LABELS, type EntenPalette } from "@/utils/consts/palettes.ts";

import type { SceneId, Hemisphere, SceneTheme, UserSceneId, ScenePreference, CalendarSceneId } from "../utils/types.ts";

const CALENDAR_META: Record<CalendarSceneId, Omit<SceneTheme, "reason">> = {
	halloween: { id: "halloween", label: "Halloween", labelJa: "ハロウィン", range: "24 Oct – 2 Nov" },
	christmas: { id: "christmas", label: "Christmas", labelJa: "クリスマス", range: "1 – 26 Dec" },
	shogatsu: { id: "shogatsu", label: "New Year", labelJa: "正月", range: "27 Dec – 7 Jan" },
	tanabata: { id: "tanabata", label: "Tanabata", labelJa: "七夕", range: "5 – 15 Jul" },
	winter: { id: "winter", label: "Winter", labelJa: "雪", range: "8 Jan – end of Feb" },
	autumn: { id: "autumn", label: "Autumn", labelJa: "紅葉", range: "1 Sep – 30 Nov" },
	spring: { id: "spring", label: "Spring", labelJa: "桜", range: "1 Mar – 31 May" },
	summer: { id: "summer", label: "Summer", labelJa: "蛍", range: "1 Jun – 31 Aug" },
};

function themeMeta(id: UserSceneId): Omit<SceneTheme, "reason"> {
	return { id, label: PALETTE_LABELS[id].en, labelJa: PALETTE_LABELS[id].ja, range: "Theme" };
}

/** Month/day as a 0–365-ish stamp (month*32 + day) for inclusive range checks, including wrap. */
function stamp(month: number, day: number): number {
	return month * 32 + day;
}

function inRange(m: number, d: number, m0: number, d0: number, m1: number, d1: number): boolean {
	const x = stamp(m, d);
	const a = stamp(m0, d0);
	const b = stamp(m1, d1);
	return a <= b ? x >= a && x <= b : x >= a || x <= b;
}

type MetSeason = "spring" | "summer" | "autumn" | "winter";

function meteorological(month: number, hemisphere: Hemisphere): MetSeason {
	// Northern meteorological: MAM / JJA / SON / DJF
	let s: MetSeason;
	if (month >= 3 && month <= 5) s = "spring";
	else if (month >= 6 && month <= 8) s = "summer";
	else if (month >= 9 && month <= 11) s = "autumn";
	else s = "winter";

	return hemisphere === "south" ? ({ spring: "autumn", summer: "winter", autumn: "spring", winter: "summer" }[s] as MetSeason) : s;
}

type FestivalId = "tanabata" | "halloween" | "christmas" | "shogatsu";

/** First and last day of each festival as [month, day], in calendar order of the first day. */
const FESTIVALS: ReadonlyArray<{ id: FestivalId; from: readonly [number, number]; to: readonly [number, number] }> = [
	{ id: "tanabata", from: [7, 5], to: [7, 15] },
	{ id: "halloween", from: [10, 24], to: [11, 2] },
	{ id: "christmas", from: [12, 1], to: [12, 26] },
	{ id: "shogatsu", from: [12, 27], to: [1, 7] },
];

function festivalOn(date: Date): FestivalId | null {
	return FESTIVALS.find(({ from, to }) => inRange(date.getMonth() + 1, date.getDate(), ...from, ...to))?.id ?? null;
}

/** The festival scene for a date, or `null` outside the four windows. Same dates in both hemispheres. */
function getFestival(date: Date): SceneTheme | null {
	const id = festivalOn(date);
	return id === null ? null : { ...CALENDAR_META[id], reason: `Festival: ${CALENDAR_META[id].label} (${CALENDAR_META[id].range})` };
}

/** The festival that is on, or the next one to come. */
export function upcomingFestival(date: Date): { id: FestivalId; now: boolean } {
	const current = festivalOn(date);
	if (current !== null) return { id: current, now: true };
	const today = stamp(date.getMonth() + 1, date.getDate());
	return { id: FESTIVALS.find(({ from }) => stamp(...from) > today)?.id ?? "tanabata", now: false };
}

/**
 * Pick the calendar scene for a date.
 *
 * Festival windows (same in both hemispheres) win over the meteorological season:
 * Halloween, Christmas, Shōgatsu, Tanabata. Seasons invert in the southern hemisphere;
 * festivals do not.
 */
export function getSeasonalTheme(date: Date = new Date(), hemisphere: Hemisphere = "north"): SceneTheme {
	const festival = getFestival(date);
	if (festival) return festival;

	const season = meteorological(date.getMonth() + 1, hemisphere);
	const hemi = hemisphere === "south" ? "southern" : "northern";
	return { ...CALENDAR_META[season], reason: `Meteorological ${season} (${hemi} hemisphere)` };
}

export function resolveScene(
	pref: ScenePreference,
	date: Date = new Date(),
	hemisphere: Hemisphere = "north",
	palette?: EntenPalette | string,
): SceneId | null {
	return getSceneTheme(pref, date, hemisphere, palette)?.id ?? null;
}

/** Resolve the sidebar scene. On `"auto"` a festival beats the app palette, which beats the season; `"theme"` skips the festivals. */
export function getSceneTheme(
	pref: ScenePreference,
	date: Date = new Date(),
	hemisphere: Hemisphere = "north",
	palette?: EntenPalette | string,
): SceneTheme | null {
	if (pref === "off") return null;
	if (pref === "auto" || pref === "theme") {
		const festival = pref === "auto" ? getFestival(date) : null;
		if (festival) return festival;
		if (palette && isEntenPalette(palette)) return { ...themeMeta(palette), reason: `App theme: ${PALETTE_LABELS[palette].en}` };
		return getSeasonalTheme(date, hemisphere);
	}
	if (isEntenPalette(pref)) return { ...themeMeta(pref), reason: "Manual theme" };
	return { ...CALENDAR_META[pref], reason: "Manual preview" };
}

export const SEASON_CATALOG: Array<SceneTheme> = (Object.keys(CALENDAR_META) as Array<CalendarSceneId>).map((id) => ({
	...CALENDAR_META[id],
	reason: "Manual preview",
}));

export const SCENE_CATALOG: Array<SceneTheme> = [...SEASON_CATALOG, ...ENTEN_PALETTES.map((id) => ({ ...themeMeta(id), reason: "Theme" }))];

/** A representative date in the given year (adjacent year for early-Jan Shōgatsu). */
export function previewDateFor(id: CalendarSceneId, year = 2026): Date {
	const table: Record<CalendarSceneId, [number, number]> = {
		halloween: [10, 31],
		christmas: [12, 24],
		autumn: [11, 29],
		shogatsu: [1, 1],
		tanabata: [7, 7],
		winter: [1, 20],
		summer: [6, 20],
		spring: [4, 5],
	};
	const [m, d] = table[id];
	const y = id === "shogatsu" ? year + 1 : year;
	return new Date(y, m - 1, d, 12, 0, 0);
}
