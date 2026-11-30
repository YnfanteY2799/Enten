import { type EntenPalette, isThemeScenePalette } from "@/utils/consts/palettes.ts";

import type { SceneId, Hemisphere, SceneTheme, UserSceneId, ScenePreference, CalendarSceneId } from "../utils/types.ts";

const CALENDAR_META: Record<CalendarSceneId, Omit<SceneTheme, "reason">> = {
	halloween: {
		id: "halloween",
		label: "Halloween",
		labelJa: "ハロウィン",
		range: "24 Oct – 2 Nov",
	},
	christmas: {
		id: "christmas",
		label: "Christmas",
		labelJa: "クリスマス",
		range: "1 – 26 Dec",
	},
	shogatsu: {
		id: "shogatsu",
		label: "New Year",
		labelJa: "正月",
		range: "27 Dec – 7 Jan",
	},
	tanabata: {
		id: "tanabata",
		label: "Tanabata",
		labelJa: "七夕",
		range: "5 – 15 Jul",
	},
	winter: {
		id: "winter",
		label: "Winter",
		labelJa: "雪",
		range: "8 Jan – end of Feb",
	},
	autumn: {
		id: "autumn",
		label: "Autumn",
		labelJa: "紅葉",
		range: "1 Sep – 30 Nov",
	},
	spring: {
		id: "spring",
		label: "Spring",
		labelJa: "桜",
		range: "1 Mar – 31 May",
	},
	summer: {
		id: "summer",
		label: "Summer",
		labelJa: "蛍",
		range: "1 Jun – 31 Aug",
	},
};

const USER_META: Record<UserSceneId, Omit<SceneTheme, "reason">> = {
	jazz: { id: "jazz", label: "Jazz", labelJa: "ジャズ", range: "Theme" },
	tokyo: { id: "tokyo", label: "Tokyo", labelJa: "東京", range: "Theme" },
	"jazz-night": {
		id: "jazz-night",
		label: "Jazz Night",
		labelJa: "夜ジャズ",
		range: "Theme",
	},
	"tokyo-jazz": {
		id: "tokyo-jazz",
		label: "Tokyo Jazz",
		labelJa: "東京ジャズ",
		range: "Theme",
	},
	"tokyo-night": {
		id: "tokyo-night",
		label: "Tokyo Night",
		labelJa: "東京ナイト",
		range: "Theme",
	},
	"tokyo-jazz-night": {
		id: "tokyo-jazz-night",
		label: "Tokyo Jazz Night",
		labelJa: "東京夜ジャズ",
		range: "Theme",
	},
};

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

	return hemisphere === "south"
		? ({
				spring: "autumn",
				summer: "winter",
				autumn: "spring",
				winter: "summer",
			}[s] as MetSeason)
		: s;
}

/**
 * Pick the sidebar's calendar scene for a date.
 *
 * Festival windows (same in both hemispheres) win over the meteorological season:
 * Halloween, Christmas, Shōgatsu, Tanabata. Seasons invert in the southern hemisphere;
 * festivals do not.
 */
export function getSeasonalTheme(date: Date = new Date(), hemisphere: Hemisphere = "north"): SceneTheme {
	const month = date.getMonth() + 1;
	const day = date.getDate();

	if (inRange(month, day, 10, 24, 11, 2))
		return {
			...CALENDAR_META.halloween,
			reason: "Festival: Halloween (24 Oct – 2 Nov)",
		};

	if (inRange(month, day, 12, 1, 12, 26))
		return {
			...CALENDAR_META.christmas,
			reason: "Festival: Christmas (1–26 Dec)",
		};

	if (inRange(month, day, 12, 27, 1, 7))
		return {
			...CALENDAR_META.shogatsu,
			reason: "Festival: Shōgatsu / New Year (27 Dec – 7 Jan)",
		};

	if (inRange(month, day, 7, 5, 7, 15))
		return {
			...CALENDAR_META.tanabata,
			reason: "Festival: Tanabata (5–15 Jul)",
		};

	const season = meteorological(month, hemisphere);
	const hemi = hemisphere === "south" ? "southern" : "northern";
	return {
		...CALENDAR_META[season],
		reason: `Meteorological ${season} (${hemi} hemisphere)`,
	};
}

export function resolveScene(
	pref: ScenePreference,
	date: Date = new Date(),
	hemisphere: Hemisphere = "north",
	palette?: EntenPalette | string,
): SceneId | null {
	return getSceneTheme(pref, date, hemisphere, palette)?.id ?? null;
}

export function getSceneTheme(
	pref: ScenePreference,
	date: Date = new Date(),
	hemisphere: Hemisphere = "north",
	palette?: EntenPalette | string,
): SceneTheme | null {
	if (pref === "off") return null;
	if (pref === "auto" && palette && isThemeScenePalette(palette)) {
		return {
			...USER_META[palette],
			reason: `App theme: ${USER_META[palette].label}`,
		};
	}

	if (pref !== "auto" && pref in USER_META) return { ...USER_META[pref as UserSceneId], reason: "Manual theme" };
	if (pref !== "auto")
		return {
			...CALENDAR_META[pref as CalendarSceneId],
			reason: "Manual preview",
		};

	return getSeasonalTheme(date, hemisphere);
}

export const SEASON_CATALOG: Array<SceneTheme> = (Object.keys(CALENDAR_META) as Array<CalendarSceneId>).map((id) => ({
	...CALENDAR_META[id],
	reason: "Manual preview",
}));

export const SCENE_CATALOG: Array<SceneTheme> = [
	...SEASON_CATALOG,
	...(Object.keys(USER_META) as Array<UserSceneId>).map((id) => ({
		...USER_META[id],
		reason: "Theme",
	})),
];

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
