/**
 * Enten app palettes (`html[data-palette]`). The FOUC boot script in
 * `index.html` reads the same list from `localStorage` key `enten.ui`.
 */
export const ENTEN_PALETTES = [
	"ai",
	"shu",
	"jazz",
	"tokyo",
	"matcha",
	"sakura",
	"kinzumi",
	"tokyo-jazz",
	"jazz-night",
	"tokyo-night",
	"tokyo-jazz-night",
] as const;

export type EntenPalette = (typeof ENTEN_PALETTES)[number];

/** Palettes that have a matching sidebar background scene. */
export const THEME_SCENE_PALETTES = ["jazz", "jazz-night", "tokyo", "tokyo-jazz", "tokyo-night", "tokyo-jazz-night"] as const;

export type ThemeSceneId = (typeof THEME_SCENE_PALETTES)[number];

export function isEntenPalette(value: string): value is EntenPalette {
	return (ENTEN_PALETTES as readonly string[]).includes(value);
}

export function isThemeScenePalette(value: string): value is ThemeSceneId {
	return (THEME_SCENE_PALETTES as readonly string[]).includes(value);
}

export const PALETTE_LABELS: Record<EntenPalette, { en: string; ja: string }> = {
	shu: { en: "Shu", ja: "朱" },
	ai: { en: "Ai", ja: "藍" },
	matcha: { en: "Matcha", ja: "抹茶" },
	sakura: { en: "Sakura", ja: "桜" },
	kinzumi: { en: "Kinzumi", ja: "金墨" },
	jazz: { en: "Jazz", ja: "ジャズ" },
	"jazz-night": { en: "Jazz Night", ja: "夜ジャズ" },
	tokyo: { en: "Tokyo", ja: "東京" },
	"tokyo-jazz": { en: "Tokyo Jazz", ja: "東京ジャズ" },
	"tokyo-night": { en: "Tokyo Night", ja: "東京ナイト" },
	"tokyo-jazz-night": { en: "Tokyo Jazz Night", ja: "東京夜ジャズ" },
};

const UI_KEY = "enten.ui";

export function readAppPalette(): EntenPalette {
	if (typeof document !== "undefined") {
		const live = document.documentElement.dataset.palette;
		if (live && isEntenPalette(live)) return live;
	}
	if (typeof localStorage === "undefined") return "shu";
	try {
		const raw = localStorage.getItem(UI_KEY);
		if (!raw) return "shu";
		const parsed = JSON.parse(raw) as { palette?: string };
		return parsed.palette && isEntenPalette(parsed.palette) ? parsed.palette : "shu";
	} catch {
		return "shu";
	}
}

export function writeAppPalette(palette: EntenPalette): void {
	if (typeof document !== "undefined") {
		document.documentElement.dataset.palette = palette;
	}
	if (typeof localStorage === "undefined") return;
	try {
		const raw = localStorage.getItem(UI_KEY);
		const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
		localStorage.setItem(UI_KEY, JSON.stringify({ ...prev, palette }));
	} catch {
		/* ignore quota / private mode */
	}
}
