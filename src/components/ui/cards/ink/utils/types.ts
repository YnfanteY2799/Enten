import type { Hemisphere } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";

export type InkPhase = "dawn" | "day" | "dusk" | "night";

export type InkSeason = "spring" | "summer" | "autumn" | "winter";

/**
 * How alive the scene is.
 * `full` swims, drifts and falls · `calm` keeps koi and ripples but drops the particles · `still` paints one frozen frame.
 */
export type InkSceneLevel = "full" | "calm" | "still";

/** The ten traditional koi varieties. */
export type ClassicKoiVarietyId = "kohaku" | "sanke" | "showa" | "tancho" | "ogon" | "platinum" | "asagi" | "benigoi" | "shiro-utsuri" | "chagoi";

/** One koi per Enten palette, named in the koi-variety style. Colours live in `koiPalettes.ts`. */
export type PaletteKoiVarietyId =
	| "shu-nishiki"
	| "ai-shusui"
	| "matcha-nishiki"
	| "sakura-nishiki"
	| "kinzumi-utsuri"
	| "kissa-chagoi"
	| "yoru-jazz"
	| "tokyo-tancho"
	| "yugure-nishiki"
	| "denko-shusui"
	| "amayadori-kin"
	| "soso-midori"
	| "tsukiyo-fuji"
	| "tabiji-asagi"
	| "tomoshibi-yoru"
	| "kaneda-kohaku"
	| "neon-showa"
	| "kingyo-en"
	| "beni-magatsumi"
	| "hinoko-karasu"
	| "yuri-shiro"
	| "inazuma-shusui"
	| "mumei-hagane"
	| "yakiire";

export type KoiVarietyId = ClassicKoiVarietyId | PaletteKoiVarietyId;

/** The part of the card that is water, in pixels from the card's top. Koi, rings and jumps start inside it.
 * `surface` is how far under `top` the water is drawn, when a koi's back may break it: splashes land there. */
export type InkPondBox = { top: number; height: number; surface?: number };

/** Where the clock and the calendar put the scene. Pure data, so every look can be checked without waiting for the sun. */
export type InkSky = {
	phase: InkPhase;
	season: InkSeason;
	/** Decimal local hour, 0 to 24. */
	hour: number;
	/** Sun position along its arc, 0 (rising) to 1 (setting). `null` when the sun is down. */
	sun: number | null;
	/** Moon position along its arc, 0 to 1. `null` by day. */
	moon: number | null;
};

export type InkSkyInput = {
	/** Calendar date. Defaults to now. */
	date?: Date;
	/** Decimal hour, 0 to 24. Defaults to the clock on `date`. */
	hour?: number;
	/** `auto` follows the clock (or `hour`). */
	time?: InkPhase | "auto";
	/** `auto` follows the calendar. */
	season?: InkSeason | "auto";
	hemisphere?: Hemisphere;
};
