/**
 * Enten app palettes (`html[data-palette]`). The FOUC boot script in
 * `index.html` reads the same list from `localStorage` key `enten.ui`.
 */
export const ENTEN_PALETTES = [
	"ai",
	"shu",
	"jazz",
	"tokyo",
	"akira",
	"matcha",
	"sakura",
	"kinzumi",
	"frieren",
	"journey",
	"tokyo-jazz",
	"jazz-night",
	"tokyo-night",
	"akira-night",
	"frieren-night",
	"journey-night",
	"tokyo-jazz-night",
] as const;

export type EntenPalette = (typeof ENTEN_PALETTES)[number];

/** Palettes that have a matching sidebar background scene. */
export const THEME_SCENE_PALETTES = ["jazz", "jazz-night", "tokyo", "tokyo-jazz", "tokyo-night", "tokyo-jazz-night"] as const;

export type ThemeSceneId = (typeof THEME_SCENE_PALETTES)[number];

export function isEntenPalette(value: string): value is EntenPalette {
	return (ENTEN_PALETTES as ReadonlyArray<string>).includes(value);
}

export function isThemeScenePalette(value: string): value is ThemeSceneId {
	return (THEME_SCENE_PALETTES as ReadonlyArray<string>).includes(value);
}

export const PALETTE_LABELS: Record<EntenPalette, { en: string; ja: string }> = {
	ai: { en: "Ai", ja: "藍" },
	shu: { en: "Shu", ja: "朱" },
	jazz: { en: "Jazz", ja: "ジャズ" },
	tokyo: { en: "Tokyo", ja: "東京" },
	sakura: { en: "Sakura", ja: "桜" },
	akira: { en: "Akira", ja: "アキラ" },
	matcha: { en: "Matcha", ja: "抹茶" },
	kinzumi: { en: "Kinzumi", ja: "金墨" },
	frieren: { en: "Frieren", ja: "葬送" },
	journey: { en: "Journey", ja: "旅路" },
	"jazz-night": { en: "Jazz Night", ja: "夜ジャズ" },
	"tokyo-jazz": { en: "Tokyo Jazz", ja: "東京ジャズ" },
	"akira-night": { en: "Akira Night", ja: "夜アキラ" },
	"tokyo-night": { en: "Tokyo Night", ja: "東京ナイト" },
	"frieren-night": { en: "Frieren Night", ja: "夜葬送" },
	"journey-night": { en: "Journey Night", ja: "夜旅路" },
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
	if (typeof document !== "undefined") document.documentElement.dataset.palette = palette;
	if (typeof localStorage === "undefined") return;

	try {
		const raw = localStorage.getItem(UI_KEY);
		const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
		localStorage.setItem(UI_KEY, JSON.stringify({ ...prev, palette }));
	} catch {
		/* ignore quota / private mode */
	}
}
