import type { CSSProperties } from "react";

/** (rainbow: the blades egg's guests only, never part of the counts) */
export type FishSpecies = "hammerhead" | "leopard" | "reef" | "koi" | "minnow" | NewFishSpecies | "rainbow";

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

/** Kagurabachi enchanted-blades easter egg options (see `bladesEgg`). */
export interface BladesEggOptions {
	/** ms of no pointer, key, wheel, scroll or touch activity before the rainbow fish swim in (default 15000) */
	idleMs?: number;
	/**
	 * when the egg may run: 'variant-full' (default: variant="full", or any non-Enten variant when the option is passed
	 * explicitly), 'water-high' (whenever waterIntensity="high"), 'always' (any variant except Enten)
	 */
	trigger?: "variant-full" | "water-high" | "always";
	/** how many rainbow fish swim in (default 10, 4–16) */
	rainbowFish?: number;
	/** ms from the rainbow fish arriving to the blades inking in (default 10000) */
	bladesAfterMs?: number;
	/** ms between the storm cloud's lightning strikes on Cloud Gouger (default 7000) */
	lightningMs?: number;
	/**
	 * clicking a nailed blade plays its effect over the whole screen; three clicks in a row on the same blade theme the
	 * pond after it until another blade is chosen the same way or the egg ends (default true; needs `interactive`)
	 */
	clickable?: boolean;
}

export interface FishingEggOptions {
	/** ms of no pointer, key, wheel, scroll or touch activity before the line is cast (default 10000) */
	idleMs?: number;
	/** when the egg may run: 'variant-medium' (default: variant="medium", or any non-Enten variant when the option is passed explicitly) or 'always' (any variant except Enten) */
	trigger?: "variant-medium" | "always";
	/** ms between bites (default 7000) */
	catchEveryMs?: number;
	/** every this many catches new fish swim in (default 3) */
	restockEvery?: number;
	/** how many swim in (random species and colours, default 4) */
	restockCount?: number;
	/** after this many catches in a row sakura petals start falling onto the water (default 10) */
	sakuraAfter?: number;
	/** ms each petal stays on the water before it fades or sinks (default 10000) */
	petalMs?: number;
}

/** Reported through `onEasterEgg` when an easter egg starts or ends (e.g. to fade your heading a little). */
export interface EasterEggEvent {
	egg: "blades" | "enten-finale" | "fishing";
	active: boolean;
	/**
	 * blades egg: the phase that just started ('rainbow' when the fish swim in, 'blades' when the swords ink in,
	 * 'effect' when a blade is clicked, 'theme' when three clicks theme the pond after it).
	 * fishing egg: 'cast' when the line lands, 'catch' on each catch, 'sakura' when the petals start to fall
	 */
	phase?: "rainbow" | "blades" | "effect" | "theme" | "cast" | "catch" | "sakura";
	/** blades egg: the blade clicked / themed after */
	blade?: "enten" | "magatsumi" | "tobimune" | "koyoi" | "kuregumo";
	/** fishing egg: catches so far (in a row) */
	catches?: number;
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
	 * from a random edge and joins the ring. Once all of the ring's original koi are gone, the next idle plays the
	 * finale: 復讐 · 剣 · 平和 inside the ring with a ring of ripples along the koi's path, Enten lying on top of the
	 * ring and the pheasant perched on its handle. A leave signal mid-run (see `eggEndsOn`) starts the egg over (the
	 * finale fades, the ring's koi swim back in, the count resets); moving, clicking or grabbing a koi does not. Skipped with prefers-reduced-motion. Default on; false turns it off.
	 * (`persist` is deprecated and ignored: the finale is no longer remembered across reloads.)
	 */
	easterEgg?: boolean | { idleMs?: number; respawnMs?: number; persist?: "session" | "local" | false };
	/**
	 * Kagurabachi blades easter egg: after `idleMs` idle (default 15 s) rainbow fish swim in; 10 s later the five
	 * enchanted blades ink in, nailed point-down into the pond (淵天 Enten top, 勾罪 Magatsumi centre, 飛宗 Tobimune
	 * right, 枯夜 Koyoi left, 刳雲 Cloud Gouger bottom), each with its companion (pheasant, butterfly, crow, lily, storm
	 * cloud), and the rainbow fish circle Magatsumi. Clicking a blade plays its effect over the whole screen; three
	 * clicks in a row on one blade theme the pond after it (see BladesEggOptions.clickable). Moving, clicking
	 * (water, blades, fish) and grabbing fish never end it; a leave signal does (see `eggEndsOn`). It ends gracefully;
	 * it re-arms after the next idle.
	 * Default: on for variant="full" (see BladesEggOptions.trigger). false turns it off.
	 */
	bladesEgg?: boolean | BladesEggOptions;
	/**
	 * Fishing easter egg: after `idleMs` idle (default 10 s) a fishing line is cast in from an edge and the bobber
	 * lands with a ring; every 7 s a fish takes it, struggles and is reeled up and out; every 3 catches 4 new fish
	 * swim in; after 10 catches in a row sakura petals drift down onto the water (each floats 10 s, then fades or
	 * sinks). Only a leave signal (see `eggEndsOn`) ends it gracefully (the line reels in, the pond goes back to its usual fish); it re-arms
	 * after the next idle. Default: on for variant="medium" (see FishingEggOptions.trigger). false turns it off.
	 */
	fishingEgg?: boolean | FishingEggOptions;
	/**
	 * Fish can be picked up and dragged with the pointer or a finger (needs `interactive`). Default true.
	 * Where there is no fish, clicks and taps go through to the page as usual.
	 */
	grabbable?: boolean;
	/**
	 * What ends a running easter egg (the blades egg, the fishing egg, the Enten finale and its pheasant).
	 * 'leave' (default): only a deliberate leave signal: a key press (modifier keys alone don't count), a mouse wheel
	 * or any scroll, focus moving into an input / textarea / select / editable element, or the tab being hidden.
	 * Pointer moves, hovering, clicks and taps (on blades, fish or open water), triple-clicks and fish grabs / drags
	 * never end an egg, so you can play with it. 'activity': the old behaviour, any pointer, key, wheel, scroll or
	 * touch activity ends it (for the blades egg a press on a blade or a fish is still its own).
	 * Either way the idle timer that starts an egg resets on any activity.
	 */
	eggEndsOn?: "leave" | "activity";
	/** Called when an easter egg starts or ends (the blades egg, or the Enten finale). */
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

/** Counts and sizes parsed from `countsKey`; a change rebuilds (or reconciles) the fish. */
export interface Counts {
	koi: number;
	sharks: number;
	ghosts: number;
	enten: boolean;
	schools: number;
	extra: Array<number>;
	schoolSize: number;
	sharkScale: number;
	entenKoi: ReadonlyArray<KoiVariety> | null;
}

export interface Dragonfly {
	x: number;
	y: number;
	tx: number;
	ty: number;
	heading: number;
	rest: number;
	phase: number;
}

/** A ripple ring on the water surface. */
export interface Wave {
	x: number;
	y: number;
	age: number;
	life: number;
	ringSpeed: number;
	amp: number;
}

/** High water: a splash droplet thrown from a click. */
export interface Drop {
	x: number;
	y: number;
	vx: number;
	vy: number;
	z: number;
	vz: number;
}

export interface Lily {
	x: number;
	y: number;
	r: number;
	rot: number;
	phase: number;
	/** colour = petal flag; bloom ≥ 0: the flower slowly opens and closes (phase), −1 = always open */
	flower: null | { r: number; color: number; dx: number; dy: number; rot: number; bloom: number };
}

export interface Reed {
	x: number;
	y: number;
	len: number;
	lean: number;
	phase: number;
	cattail: boolean;
}

export interface Lantern {
	x: number;
	y: number;
	s: number;
}

export interface Petal {
	x: number;
	y: number;
	rot: number;
	vr: number;
	color: number;
	age: number;
	life: number;
	phase: number;
}

export interface Rock {
	x: number;
	y: number;
	rx: number;
	ry: number;
	rot: number;
	shade: number;
}

export interface Bubble {
	x: number;
	y: number;
	vy: number;
	phase: number;
	age: number;
	life: number;
}

export interface Ripple {
	x: number;
	y: number;
	r0: number;
	age: number;
}

export interface Pond {
	/** 0 none, 1 small, 2 medium, 3 full */
	level: number;
	lilies: Array<Lily>;
	reeds: Array<Reed>;
	rocks: Array<Rock>;
	seaweed: Array<Reed>;
	moss: Array<Rock>;
	lantern: Lantern | null;
	caustics: boolean;
	sources: Array<[number, number]>;
}

export const EMPTY_POND: Pond = {
	level: 0,
	lilies: [],
	reeds: [],
	rocks: [],
	seaweed: [],
	moss: [],
	lantern: null,
	caustics: false,
	sources: [],
};

export type DecorConfig = Required<Omit<PondDecorations, "level">> & { level: number };

/** An ellipse band kept clear of decorations (the Enten orbit). */
export interface Ring {
	cx: number;
	cy: number;
	rx: number;
	ry: number;
	pad: number;
}
