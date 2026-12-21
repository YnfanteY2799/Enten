import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { PaletteKoiVarietyId } from "./types.ts";

/** The app palettes, plus Frieren, Journey and Akira (with night variants) from `docs/reference/globals.css`, and the seven blades. */
export type KoiPaletteId = EntenPalette | "frieren" | "frieren-night" | "journey" | "journey-night" | "akira" | "akira-night";

export type KoiPaletteLook = {
	id: PaletteKoiVarietyId;
	/** Romaji, in the koi-variety style. */
	label: string;
	kanji: string;
	/** Source palette id, the same string as `html[data-palette]`. */
	palette: KoiPaletteId;
	/** Body, back to flank. */
	base: readonly [back: string, flank?: string];
	/** Main patches along the back. */
	hi: string;
	/** Second colour: small ink spots, or the mirrored cheek and flank pair on a net-scaled koi. */
	sumi: string;
	fin: string;
	tail: string;
	/** `back`: patches along the back. `net`: mirrored cheek and flank pairs, on a stronger scale mesh. `cap`: one round spot on the head. */
	pattern: "back" | "net" | "cap";
	/** Dark bodies get a light edge so they do not vanish on the dark card. */
	dark: boolean;
};

type LookColours = [base: string, flank: string | null, hi: string, sumi: string, fin: string, tail: string];

/** One look per line. `flank` is `null` for a flat body. */
function look(
	id: PaletteKoiVarietyId,
	label: string,
	kanji: string,
	palette: KoiPaletteId,
	pattern: KoiPaletteLook["pattern"],
	dark: boolean,
	colours: LookColours,
): KoiPaletteLook {
	const [base, flank, hi, sumi, fin, tail] = colours;
	return { id, label, kanji, palette, base: flank === null ? [base] : [base, flank], hi, sumi, fin, tail, pattern, dark };
}

/**
 * One koi per Enten palette.
 *
 * Where the colours come from: `src/css/app.css` for the eleven palettes the app ships, and `docs/reference/globals.css` for the six later ones.
 * Each comment names the tokens. The values are copied, not read live, so a koi keeps its own colours when the user switches palette or theme.
 * Trap: if a palette's tokens are retuned, this file does not follow.
 */
export const PALETTE_LOOKS: ReadonlyArray<KoiPaletteLook> = [
	// shu: base --paper, --sidebar (light); hi --anime (light); sumi --manga (light); tail --background (light)
	look("shu-nishiki", "Shu nishiki", "朱", "shu", "back", false, ["#f7f3ea", "#ebe5d8", "#b8361e", "#2d4f86", "#b8361e", "#f2ede3"]),
	// ai: base --manga (dark), --manga (light); hi --anime (dark); sumi --anime (light)
	look("ai-shusui", "Ai shūsui", "藍", "ai", "net", false, ["#5cc3c5", "#146a72", "#93acea", "#26437a", "#5cc3c5", "#5cc3c5"]),
	// matcha: base --background (light); hi --manga (light), kogecha; sumi --anime (light); tail --background (light)
	look("matcha-nishiki", "Matcha nishiki", "抹茶", "matcha", "back", false, ["#f4f2e6", "#e3e1d2", "#8a5527", "#4a6522", "#4a6522", "#eeede3"]),
	// sakura: base --background (light); hi --anime (dark); sumi --anime (light)
	look("sakura-nishiki", "Sakura nishiki", "桜", "sakura", "back", false, ["#fbf6f7", "#f5eff0", "#f08fb1", "#a8355c", "#f08fb1", "#f5eff0"]),
	// kinzumi: base --manga (light), sumi; hi --gold (dark); sumi --anime (light)
	look("kinzumi-utsuri", "Kinzumi utsuri", "金墨", "kinzumi", "back", true, ["#262626", "#141414", "#d6b062", "#7d5f17", "#d6b062", "#7d5f17"]),
	// jazz: base --anime (dark), --anime (light); hi --manga (dark); sumi --manga (light), walnut; fin --gold (light)
	look("kissa-chagoi", "Kissa chagoi", "喫茶", "jazz", "net", false, ["#e0a45a", "#9a4f12", "#d4b896", "#4a2e18", "#c4a35a", "#e0a45a"]),
	// jazz-night: base --manga (light); hi --anime (dark), brass; sumi --manga (dark)
	look("yoru-jazz", "Yoru jazz", "夜ジャズ", "jazz-night", "back", true, ["#2a3f6e", "#1b2a4d", "#d4a04a", "#7ea0e0", "#7ea0e0", "#d4a04a"]),
	// tokyo: base --paper, --sidebar (light); hi --anime (light), signal red; sumi --manga (light), JR navy
	look("tokyo-tancho", "Tokyo tanchō", "東京", "tokyo", "cap", false, ["#f7f8fa", "#eceef1", "#c41428", "#1f4e99", "#d5d8dd", "#1f4e99"]),
	// tokyo-jazz: base --background (light); hi --anime (light); sumi --manga (light); fin --gold (light); tail --anime (dark)
	look("yugure-nishiki", "Yūgure nishiki", "夕暮", "tokyo-jazz", "back", false, ["#f3ece4", "#efe8e0", "#ad461a", "#3d4a7a", "#c4a35a", "#e8a05a"]),
	// tokyo-night: base --manga (dark), --manga (light); hi --anime (dark); sumi --anime (light)
	look("denko-shusui", "Denkō shūsui", "電光", "tokyo-night", "net", false, ["#4ec4d8", "#0b7480", "#7c8cff", "#3e4ec8", "#7c8cff", "#4ec4d8"]),
	// tokyo-jazz-night: base --anime (dark), --anime (light); hi --manga (dark); sumi --manga (light)
	look("amayadori-kin", "Amayadori kin", "雨宿り", "tokyo-jazz-night", "net", false, ["#e8b84a", "#8a5a12", "#4ec8e8", "#2a4e7a", "#4ec8e8", "#e8b84a"]),
	// frieren: base --anime (dark), --anime (light); docs/reference/globals.css; hi --background (light); sumi --manga (light); fin --gold (dark)
	look("soso-midori", "Sōsō midori", "葬送", "frieren", "back", false, ["#8fdcc4", "#256a57", "#f1eff6", "#80600f", "#efcd74", "#8fdcc4"]),
	// frieren-night: base --background (light); docs/reference/globals.css; hi --manga (dark); sumi --anime (light); fin --anime (dark)
	look("tsukiyo-fuji", "Tsukiyo fuji", "月夜", "frieren-night", "back", false, ["#f1f3fb", "#e8ebf2", "#c9a7f2", "#3a4fa3", "#9fb8ff", "#c9a7f2"]),
	// journey: base --anime (dark), --anime (light); docs/reference/globals.css; hi meadow-green surface (design-system.md); sumi --manga (light); fin --manga (dark)
	look("tabiji-asagi", "Tabiji asagi", "旅路", "journey", "net", false, ["#8ec5ef", "#245f8c", "#e2e9d6", "#a3441b", "#f2a374", "#8ec5ef"]),
	// journey-night: base --anime (light); docs/reference/globals.css; hi --anime (dark), lantern; sumi --manga (dark)
	look("tomoshibi-yoru", "Tomoshibi yoru", "灯火", "journey-night", "back", true, ["#2f4f86", "#1d3258", "#ffb45e", "#7fd1c9", "#7fd1c9", "#ffb45e"]),
	// akira: base --background (light), concrete; docs/reference/globals.css; hi --anime (light), Kaneda red; sumi --manga (light), Neo-Tokyo navy
	look("kaneda-kohaku", "Kaneda kōhaku", "アキラ", "akira", "back", false, ["#f1efeb", "#ebe9e5", "#c1121f", "#1e2a44", "#d9d6cf", "#1e2a44"]),
	// akira-night: base --foreground (light); docs/reference/globals.css; hi --anime (dark), neon red; sumi --manga (dark), sign cyan
	look("neon-showa", "Neon showa", "夜アキラ", "akira-night", "back", true, ["#26243a", "#13121c", "#ff2e4d", "#3ee6f0", "#3ee6f0", "#ff2e4d"]),
	// enten: base --background (dark), lifted; hi --anime (dark), goldfish vermilion; sumi --manga (dark), gold
	look("kingyo-en", "Kingyo en", "淵天", "enten", "back", true, ["#1a1c24", "#0d0e13", "#ff6a45", "#e8b450", "#ff6a45", "#e8b450"]),
	// magatsumi: base --background (dark), lifted; hi --anime (dark), crimson; sumi --manga (dark)
	look("beni-magatsumi", "Beni magatsumi", "勾罪", "magatsumi", "back", true, ["#241a26", "#120c14", "#ff4f6d", "#c5a8e8", "#ff4f6d", "#c5a8e8"]),
	// tobimune: base --manga (light), crow; hi --anime (dark), flame; sumi --manga (dark), ember
	look("hinoko-karasu", "Hinoko karasu", "飛宗", "tobimune", "back", true, ["#2f2a33", "#18141a", "#ff7d33", "#ffc65a", "#ff7d33", "#ffc65a"]),
	// koyoi: base lily white; hi --manga (dark), mimosa; sumi --anime (light), pad green
	look("yuri-shiro", "Yuri shiro", "枯夜", "koyoi", "back", false, ["#f4f6f2", "#e9eee9", "#f2d35a", "#2c6b5f", "#f2d35a", "#e9eee9"]),
	// kuregumo: base --anime (dark), --anime (light); hi --manga (dark), lightning; sumi --foreground (light)
	look("inazuma-shusui", "Inazuma shūsui", "刳雲", "kuregumo", "net", false, ["#a9c6ff", "#2d4ca8", "#ffe07a", "#111620", "#a9c6ff", "#a9c6ff"]),
	// mumei: base steel, --manga (dark); hi --anime (dark), ember; sumi --manga (light); tail --anime (light)
	look("mumei-hagane", "Mumei hagane", "無銘", "mumei", "cap", false, ["#d9dade", "#b7bec8", "#ff9a4a", "#475059", "#b7bec8", "#9a4a1c"]),
	// mumei-night: base --anime (light); hi --manga (dark), hot steel; sumi --anime (dark), night water
	look("yakiire", "Yakiire", "夜無銘", "mumei-night", "net", true, ["#275a80", "#132c42", "#ff9150", "#7fbbe8", "#7fbbe8", "#ff9150"]),
];
