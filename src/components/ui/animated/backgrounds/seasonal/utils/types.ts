export type CalendarSceneId = "halloween" | "autumn" | "christmas" | "shogatsu" | "winter" | "spring" | "summer" | "tanabata";

export type UserSceneId = "jazz" | "jazz-night" | "tokyo" | "tokyo-jazz" | "tokyo-night" | "tokyo-jazz-night";

export type SceneId = CalendarSceneId | UserSceneId;

/** Controlled scene preference. `"auto"` follows the calendar (festivals over seasons). */
export type ScenePreference = "auto" | SceneId | "off";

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
