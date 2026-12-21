import type { EntenPalette } from "@/utils/consts/palettes.ts";

export type CalendarSceneId = "halloween" | "autumn" | "christmas" | "shogatsu" | "winter" | "spring" | "summer" | "tanabata";

/** One scene per app palette, under the palette's own id. */
export type UserSceneId = EntenPalette;

export type SceneId = CalendarSceneId | UserSceneId;

/**
 * Controlled scene preference. `"auto"` shows the app palette's scene, with festivals on their dates;
 * `"theme"` shows the palette's scene all year.
 */
export type ScenePreference = "auto" | "theme" | SceneId | "off";

export type Hemisphere = "north" | "south";

export type SceneTheme = {
	labelJa: string;
	reason: string;
	label: string;
	/** Inclusive calendar window, or `"Manual"` for user-picked scenes. */
	range: string;
	id: SceneId;
};

export type ScenePointer = { x: number; y: number; inside: boolean };

export type SceneContext = {
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
	/** Seconds since the layer mounted. */
	t: number;
	dt: number;
	dark: boolean;
	primary: string;
	reduced: boolean;
	/** Pointer in layer-local CSS pixels. Particles drift away when `inside`. */
	pointer: ScenePointer;
	/** Global wind, px/s, already eased. */
	wind: number;
	/** The passing gust, -1 to 1 (right is positive); 0 between gusts. Already part of `wind`. */
	gust: number;
	/** Decimal local hour (0–24). Overridable for demos. */
	hour: number;
	/** Seasonal weather driving city rain. */
	weather: "spring" | "tsuyu" | "summer" | "autumn" | "winter";
};

export type ScenePainter<S = unknown> = {
	resize?: (state: S, w: number, h: number, rng: () => number) => void;
	init: (w: number, h: number, rng: () => number) => S;
	frame: (state: S, c: SceneContext) => void;
	/** Soft wash behind particles so labels stay readable. */
	veil: { light: string; dark: string };
	/** Sparse glyph-field punctuation, e.g. `、。・`. */
	fieldGlyphs: string;
	/** Signature hanging-scroll character, painted very faintly. */
	kanji: string;

	id: SceneId;
};
