import type { CSSProperties } from "react";

export type FishSpecies = "hammerhead" | "leopard" | "reef" | "koi" | "minnow" | NewFishSpecies;

/**
 * Extra species: kodama (small pale glowing spirit koi), saury (mackerel pike / sanma: needle-thin, fast, schooling),
 * tuna (big torpedo, dark blue back, yellow finlets), mackerel (tiger-striped back, schooling), cod (mottled, slow, barbel).
 */
export type NewFishSpecies = "kodama" | "saury" | "tuna" | "mackerel" | "cod";

/** @deprecated use FishSpecies */
export type SharkSpecies = FishSpecies;

export type AsciiSharksVariant = "small" | "medium" | "full" | "enten";

/** aka = deep solid red, karasu = solid black (drawn charcoal so it reads on a black page) */
export type KoiVariety = "kohaku" | "sanke" | "showa" | "ogon" | "shiro" | "aka" | "karasu";

/** Pond density: small = a few pads, reeds and pebbles; medium = richer; full = a lush pond. */
export type DecorationVariant = "none" | "small" | "medium" | "full";

export interface PondDecorations {
	/** Lily pads (fish pass underneath). */
	lilies?: boolean;
	/** Lotus flowers on some pads. */
	flowers?: boolean;
	/** Swaying reeds / seaweed rising from the edges. */
	reeds?: boolean;
	/** Pebble clusters on the pond floor. */
	rocks?: boolean;
	/** Bubbles rising from rocks and reeds. */
	bubbles?: boolean;
	/** Rings spreading from the lily pads. */
	ripples?: boolean;
	/** Medium / full: swaying underwater plants. */
	seaweed?: boolean;
	/** Medium / full: petals drifting on the current. */
	petals?: boolean;
	/** Medium / full: dragonflies darting above the water. */
	dragonflies?: boolean;
	/** Full: moss on the rocks, light caustics on the floor and a stone lantern in a corner. */
	extras?: boolean;
	/** Density of the parts that are on (default 'small'). */
	level?: Exclude<DecorationVariant, "none">;
}

/** Idle frogs: how long the page must be idle before the first frog shows up, and how many at most. */
export interface IdleFrogs {
	/** ms without pointer, key, wheel or scroll activity (default 8000) */
	delayMs?: number;
	/** most frogs on the pond at once (default by pond level: small 2, medium 4, full 6) */
	maxFrogs?: number;
}

/** Water surface: 'none', 'calm' (default) or 'lively'. */
export type WaterLevel = "none" | "calm" | "lively";

/**
 * How strong the water reads. 'low' (default) is the faint shimmer and thin rings.
 * 'medium' is moonlit water: thin broken crest lines drifting in three directions, soft concentric rings, gentle refraction.
 * 'high' adds more crests, small glints where waves meet, faint floor caustics and tiny click droplets.
 */
export type WaterIntensity = "low" | "medium" | "high";

export interface WaterConfig {
	/** default 'calm' */
	level?: Exclude<WaterLevel, "none">;
	/** faint drifting shimmer over the open water (default true) */
	shimmer?: boolean;
	/** ripple rings from fish, frogs, petals and clicks (default true) */
	ripples?: boolean;
	/** with `interactive`: rings follow the moving pointer (default: only when lively) */
	pointer?: boolean;
}

/** Kagurabachi kanji easter egg options (see `kanjiEgg`). */
export interface KanjiEggOptions {
	/** ms of no pointer, key, wheel, scroll or touch activity before the minnows start forming kanji (default 15000) */
	idleMs?: number;
	/** which blades, in order (ids 'enten' | 'kuregumo' | 'magatsumi' | 'kumeyuri' | 'tobimune' | 'koyoi', names or kanji); default all six */
	blades?: Array<string>;
	/**
	 * when the egg may run: 'variant-full' (default: variant="full", or any variant with minnow schools when kanjiEgg
	 * is passed explicitly), 'water-high' (whenever waterIntensity="high"), 'always' (any variant except Enten)
	 */
	trigger?: "variant-full" | "water-high" | "always";
	/** how long each kanji holds, ms (default 4500) */
	holdMs?: number;
	/** how many fish draw a kanji (default by screen area: 40–170, about 150 at 1920×1080) */
	fish?: number;
	/**
	 * after this long idle (ms, counted from when the page went idle; default 60000) the blade cycle ends: the minnows
	 * write 六平 (Rokuhira) and sea turtles start to appear until there is activity. false or 0 turns it off.
	 */
	finaleMs?: number | false;
	/** most turtles on screen at once during the 六平 ending (default 10) */
	turtles?: number;
	/** caption beside the kanji: 'kanji' (default: just the kanji, e.g. 淵天), 'full' (淵天 · Enten and a note), or false */
	captions?: "kanji" | "full" | false;
}

/** Reported through `onEasterEgg` when an easter egg starts or ends (e.g. to fade your heading a little). */
export interface EasterEggEvent {
	egg: "kanji" | "enten-finale";
	active: boolean;
	/** kanji egg: the blade being drawn */
	blade?: string;
}

/** Fractions of the canvas kept free of decorations (e.g. where your UI sits). */
export interface SafeArea {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface AsciiSharksProps {
	/**
	 * Density preset: small = 5 sharks, medium ≈ 13 fish, full ≈ 36 fish,
	 * enten = three butterfly koi chasing each other around the centre.
	 */
	variant?: AsciiSharksVariant;
	/** Overrides the preset's shark count. */
	sharkCount?: number;
	/** Overrides the preset's koi count. */
	koiCount?: number;
	/** Overrides the preset's number of small-fish schools… */
	schoolCount?: number;
	/** …and fish per school. */
	schoolSize?: number;
	/**
	 * How many of each extra species swim in the pond (overrides the preset). Saury and mackerel come in schools.
	 * Presets: small none; medium { kodama: 2, tuna: 1, mackerel: 4 }; full { kodama: 3, saury: 6, tuna: 1, mackerel: 5, cod: 2 }.
	 */
	speciesCounts?: Partial<Record<NewFishSpecies, number>>;
	/** Overrides the preset's faint background sharks (sparse dashes). */
	ghostCount?: number;
	/** Enten: orbit radius in px (number = circle, {x, y} = ellipse). Default: a circle around the centre overlay. */
	entenRadius?: number | { x: number; y: number };
	/** Enten: average swim speed along the orbit in px/s (default 62). */
	entenSpeed?: number;
	/** Enten: orbit direction on screen (default 'cw', clockwise). */
	entenDirection?: "cw" | "ccw";
	/** Enten: the koi, evenly spaced on the circle (2 or 3; default ['aka', 'kohaku', 'karasu']). */
	entenKoi?: ReadonlyArray<KoiVariety>;
	/**
	 * Frogs hop onto the lily pads and rocks once the page has been idle a while,
	 * blink, croak and hop around, and leave as soon as there is activity again.
	 * More frogs and more kinds on richer ponds (small: a couple of green frogs; medium: tree
	 * frogs and toads too; full: a bullfrog, and frogs catching flies with a tongue flick).
	 * true = defaults ({ delayMs: 8000, maxFrogs by level }). Needs decorations (any level).
	 */
	appearOnIdle?: boolean | IdleFrogs;
	/**
	 * Enten only: an easter egg. After `idleMs` of no pointer, key, wheel, scroll or touch activity
	 * (default 45 s), a green pheasant swoops down, grabs one of the koi and flies off with it; the
	 * remaining koi re-space evenly, and `respawnMs` after the grab (default 5 s) a new koi swims in
	 * from a random edge and joins the ring. Skipped with prefers-reduced-motion. Default on; false turns it off.
	 */
	easterEgg?: boolean | { idleMs?: number; respawnMs?: number; persist?: "session" | "local" | false };
	/**
	 * Kagurabachi kanji easter egg: after `idleMs` idle (default 15 s) the minnows (plus extra minnows that swim in)
	 * gather into the kanji of each enchanted blade's name in turn (淵天 Enten, 刳雲 Kuregumo, 勾罪 Magatsumi,
	 * 酌揺 Kumeyuri, 飛宗 Tobimune, 枯夜 Koyoi), each with a themed border effect; any activity scatters them.
	 * Default: on for variant="full" (see KanjiEggOptions.trigger to change when it runs). false turns it off.
	 */
	kanjiEgg?: boolean | KanjiEggOptions;
	/** Called when an easter egg starts or ends (the kanji egg, or the Enten finale). */
	onEasterEgg?: (e: EasterEggEvent) => void;
	/**
	 * Water surface motion: a faint drifting shimmer, lily pads swaying with the swell,
	 * and ripple rings from surfacing / turning fish, the Enten tails, frogs, petals and clicks.
	 * 'none' | 'calm' | 'lively', true (= 'calm') / false, or a config. Default 'calm'.
	 */
	water?: boolean | WaterLevel | WaterConfig;
	/**
	 * How visible the water is (needs `water` on): 'low' (default, the subtle look),
	 * 'medium' (thin broken crest lines from three drifting wave trains, soft triple rings, gentle
	 * refraction) or 'high' (more crests, glints, faint floor caustics, tiny click droplets).
	 */
	waterIntensity?: WaterIntensity;
	/**
	 * Smooth changes when props change at runtime (default true): fish that are added swim in from a random edge,
	 * fish that are removed swim off to the nearest edge, the Enten ring koi swim in to form the ring (or swim away),
	 * and a water / intensity change crossfades over ~1.5 s. Decorations always change at once.
	 * false = the old behaviour (a fresh set of fish, water switches at once).
	 */
	transitions?: boolean;
	/**
	 * Pond decorations: 'none' | 'small' | 'medium' | 'full', or true (= 'small'),
	 * or an object to pick parts (and `level`). Default off.
	 */
	decorations?: boolean | DecorationVariant | PondDecorations;
	/** Region kept clear of decorations (fractions of width / height). */
	safeArea?: SafeArea;
	/** Grid cell size in CSS px. */
	cellWidth?: number;
	cellHeight?: number;
	/** Swim speed multiplier (1 = original pace). */
	speed?: number;
	/** Shark length range in CSS px. */
	minLength?: number;
	maxLength?: number;
	/** Shark species to draw from; repeated entries weight the pick. */
	species?: Array<FishSpecies>;
	/** Glyphs for dense / medium / sparse tiles. */
	glyphs?: { dense: string; medium: string; light: string; edge: string };
	/** Occasional glyph / tile accent colors. */
	accentColors?: Array<string>;
	/** Fraction of tiles that get an accent glyph (0..1). */
	accentChance?: number;
	/** Fish at different depths: deeper = dimmer and slightly slimmer (default true). */
	depth?: boolean;
	/** Grid line color. Use 'transparent' to hide the grid. */
	gridColor?: string;
	/** Canvas background. */
	background?: string;
	/** React to the pointer: koi drift over curiously, minnows flee, sharks barely care. */
	interactive?: boolean;
	/** Freeze the animation. Reduced-motion users get a still frame anyway. */
	paused?: boolean;
	/** Deterministic layout for a given seed. */
	seed?: number;
	className?: string;
	style?: CSSProperties;
}

export type RGB = [number, number, number];

/** Water props held for the crossfade when they change. */
export interface WaterSnapshot {
	water: AsciiSharksProps["water"];
	waterIntensity: WaterIntensity;
}
