import type { FishSpecies, KoiVariety, NewFishSpecies, RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";
import { clamp, lerp, smoothstep } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";

// ---------------------------------------------------------------- motion model
//
// Each fish is a steered agent: a handful of weighted steering vectors (seek,
// wander, school boids, avoidance, edges) give a desired heading; heading and
// speed then move toward it with limited angular velocity / acceleration, so
// turns are gradual and the body (which follows the head's path) bends into
// them. The tail-beat frequency and amplitude come from the current speed and
// swim mode, so a gliding koi straightens out and a bursting minnow flicks.
export interface Motion {
	/** cruise speed range, px/s */
	cruise: [number, number];
	/** burst speed as a multiple of cruise */
	burstMul: number;
	/** px/s² toward the target speed */
	accel: number;
	/** seconds for speed to fall to ~37% while gliding */
	glideTau: number;
	/** smallest turn radius as a fraction of body length */
	turnRadius: number;
	/** rad/s² */
	angAccel: number;
	/** tail-beat Hz = base + gain · (speed / length), capped at max */
	beatBase: number;
	beatGain: number;
	beatMax: number;
	/** tail amplitude as a fraction of length (at cruise) */
	amp: number;
	/** body wavelengths along the body: lower = more S-shaped */
	waveLen: number;
	/** envelope exponent: higher = stiffer front, motion concentrated at the tail */
	stiffness: number;
	/** burst → glide cycles (koi, minnows) vs steady cruising (sharks) */
	burstGlide: boolean;
	/** chance that a glide ends in a slow hover instead of a new burst */
	hoverChance: number;
	/** wander jitter strength */
	wander: number;
}

export type SwimMode = "cruise" | "burst" | "glide" | "hover";

export interface Fish {
	x: number;
	y: number;
	heading: number;
	/** current speed, px/s */
	v: number;
	/** speed the current mode is heading for */
	vTarget: number;
	/** this fish's own cruise speed */
	speed: number;
	angVel: number;
	mode: SwimMode;
	modeLeft: number;
	/** smoothed tail amplitude multiplier and beat frequency */
	ampScale: number;
	beat: number;
	/** −1..1 bank into the current turn (narrower body, shifted highlight) */
	roll: number;
	wanderA: number;
	retargetIn: number;
	tx: number;
	ty: number;
	/** swimming to an off-screen waypoint: edge avoidance is off */
	exiting: boolean;
	/** scatter after a startle */
	scatterA: number;
	scatterLeft: number;
	length: number;
	species: FishSpecies;
	phase: number;
	path: Array<number>; // flat [x0,y0,x1,y1,...], newest last
	/** body markings: [s, lateral -1..1, radius rel. to L, colour flag] (koi patterns, leopard spots) */
	spots: Array<[number, number, number, number]>;
	ghost: boolean;
	group: number; // school id, -1 = solo
	variety: KoiVariety;
	/** 0 = near the surface (bright), 1 = deep (dim, slimmer) */
	depth: number;
	depthBase: number;
	/** 0..1, slowing down: pectoral fins flare */
	brake: number;
	prevV: number;
	/** Enten: this koi follows the shared orbit instead of steering */
	orbit: null | {
		i: number;
		angle: number;
		/** position on the ring as a fraction of a turn (eases toward target, so the spacing evens out smoothly) */
		frac: number;
		target: number;
		/** a new koi still swimming in from the edge to its slot */
		joining: boolean;
		/** while settling into the slot: the remaining offset from it (decays to zero) */
		off: [number, number] | null;
	};
	/** Enten easter egg: this koi is being carried off by the pheasant */
	carried?: { len0: number };
	/** circling a point in a small orbit (the koi round the nailed Enten): ang = where on it, lane = radius × */
	circle?: { cx: number; cy: number; rx: number; ry: number; ang: number; lane: number; dir: 1 | -1 };
	/** held by the pointer (grab.ts): it skips its own steering until let go */
	grabbed?: boolean;
	/** fishing egg: on the hook (fishingEgg.ts steers it): swimming to the bobber, struggling, then reeled up and out */
	hooked?: { stage: "approach" | "struggle" | "reel"; t: number };
	/** blades egg: a rainbow fish; circling = holding its lane round Magatsumi (ang = where on the ring, lane = radius ×) */
	rainbow?: { circling: boolean; ang: number; lane: number };
	/** swimming away for good (a config change, a leap koi, an egg's guest): removed once off-screen, never respawned */
	departing?: boolean;
	/** Enten finale: a small koi leaping off the blade's edge (an arc out into the pond, then it swims off) */
	leap?: { t: number; T: number; x0: number; y0: number; x1: number; y1: number; len0: number };
	leapKoi?: boolean;
	/** butterfly koi (Enten): slender body, long veil fins and trailing tail streamers */
	butterfly: boolean;
	/** seconds until this fish may set off another water ripple */
	rippleCd: number;
	/** individual temperament: scales wander, mode durations and curiosity (0.8–1.25) */
	pers: number;
	/** speed-spring velocity (px/s²): speed changes ease in and out */
	accV: number;
	/** > 0 during a shark's rare sudden turn */
	snap: number;
	/** koi: the fish this one loosely follows (pairs / trios) */
	leader: Fish | null;
	followSide: number;
	/** koi: heading to / feeding at a lily pad (or gulping at the surface when px is NaN) */
	nibble: null | { x: number; y: number; px: number; py: number; left: number; feeding: boolean; gulp: number; age: number };
	/** 0..1, rising to the surface (overrides depth) */
	surface: number;
	/** a point ~45% down the body, for body-overlap checks */
	midX: number;
	midY: number;
}

export interface School {
	id: number;
	tx: number;
	ty: number;
	retargetIn: number;
	exiting: boolean;
	/** seconds until the school may startle again */
	calm: number;
	// per-step aggregates
	cx: number;
	cy: number;
	hx: number;
	hy: number;
	n: number;
}

export interface Obstacle {
	x: number;
	y: number;
	r: number;
	/** 0..1, how firmly fish steer around it (fish may slip under pads) */
	firm: number;
	pad?: boolean;
}

export interface World {
	w: number;
	h: number;
	rand: () => number;
	schools: Map<number, School>;
	obstacles: Array<Obstacle>;
	pointer: { x: number; y: number; vx: number; vy: number; active: boolean } | null;
	/** lily pads koi can feed at */
	pads: { x: number; y: number; r: number }[];
	/** slow surface current, px/s */
	current: { x: number; y: number };
	/** where koi touched the surface this step (ripples + bubbles) */
	events: { x: number; y: number }[];
}

export interface Shape {
	girth: number;
	/** fraction of length taken by the head taper */
	snout: number;
	/** 0 = rounded nose, 1 = pointed */
	point: number;
	taperFrom: number;
	/** pectoral fin: base start s, base end s, tip s, tip lateral reach */
	pec: [number, number, number, number];
	pelvic: boolean;
	/** caudal fin: upper lobe [back, lateral], lower lobe [back, lateral] */
	tail: [number, number, number, number];
	tint: RGB;
	/** fin colour (default: the body tint) */
	finTint?: RGB;
	/** body-marking colours by flag (blue channel), for species with markings */
	pattern?: Record<number, RGB>;
	/** silvery flanks: the outer body band takes the P_WHITE pattern colour */
	flank?: boolean;
}

// pattern colour flags (blue channel of the fish field)
export const P_RED = 50;

export const P_WHITE = 100;
export const P_BLACK = 150;
export const P_GOLD = 200;
export const FLAG_FIN = 255;

export const SHAPES: Record<FishSpecies, Shape> = {
	hammerhead: {
		girth: 0.092,
		snout: 0.12,
		point: 0.3,
		taperFrom: 0.36,
		pec: [0.21, 0.31, 0.43, 0.2],
		pelvic: true,
		tail: [0.24, 0.16, 0.1, 0.09],
		tint: [0.95, 0.97, 1.05],
	},
	leopard: {
		girth: 0.084,
		snout: 0.16,
		point: 0.55,
		taperFrom: 0.36,
		pec: [0.21, 0.31, 0.42, 0.17],
		pelvic: true,
		tail: [0.22, 0.14, 0.1, 0.08],
		tint: [0.92, 0.85, 0.72],
	},
	reef: {
		girth: 0.092,
		snout: 0.17,
		point: 0.8,
		taperFrom: 0.36,
		pec: [0.21, 0.31, 0.44, 0.2],
		pelvic: true,
		tail: [0.24, 0.16, 0.1, 0.09],
		tint: [0.99, 1.0, 0.97],
	},
	koi: {
		girth: 0.158,
		snout: 0.22,
		point: 0,
		taperFrom: 0.44,
		pec: [0.2, 0.27, 0.33, 0.14],
		pelvic: true,
		tail: [0.2, 0.17, 0.2, 0.17],
		tint: [1.0, 0.5, 0.2],
	},
	minnow: {
		girth: 0.085,
		snout: 0.2,
		point: 0.6,
		taperFrom: 0.4,
		pec: [0.22, 0.29, 0.35, 0.07],
		pelvic: false,
		tail: [0.15, 0.13, 0.15, 0.13],
		tint: [0.82, 0.94, 1.0],
	},
	// small spirit koi: rounded, pale, glowing
	kodama: {
		girth: 0.15,
		snout: 0.24,
		point: 0,
		taperFrom: 0.42,
		pec: [0.2, 0.27, 0.33, 0.13],
		pelvic: true,
		tail: [0.2, 0.17, 0.2, 0.17],
		tint: [0.9, 1.0, 0.97],
		finTint: [0.86, 0.98, 0.96],
	},
	// Pacific saury / mackerel pike: needle-thin, pointed beak with a yellow tip, blue back, silver flanks
	saury: {
		girth: 0.05,
		snout: 0.14,
		point: 1,
		taperFrom: 0.5,
		pec: [0.2, 0.24, 0.3, 0.04],
		pelvic: false,
		tail: [0.12, 0.09, 0.12, 0.09],
		tint: [0.42, 0.62, 1.0],
		finTint: [0.58, 0.72, 0.96],
		flank: true,
		pattern: { [P_WHITE]: [0.84, 0.9, 0.98], [P_GOLD]: [1.0, 0.82, 0.28] },
	},
	// tuna: torpedo, dark navy back, silver flanks, yellow finlets and second dorsal, tall crescent tail
	tuna: {
		girth: 0.12,
		snout: 0.16,
		point: 0.55,
		taperFrom: 0.42,
		pec: [0.22, 0.28, 0.42, 0.11],
		pelvic: false,
		tail: [0.16, 0.2, 0.16, 0.2],
		tint: [0.3, 0.44, 0.8],
		finTint: [0.36, 0.44, 0.66],
		flank: true,
		pattern: { [P_WHITE]: [0.8, 0.85, 0.92], [P_GOLD]: [1.0, 0.85, 0.24] },
	},
	// rainbow fish (the blades egg): slender, iridescent; the hue runs along the body (see rainbowRgb)
	rainbow: {
		girth: 0.14,
		snout: 0.19,
		point: 0.4,
		taperFrom: 0.42,
		pec: [0.22, 0.28, 0.37, 0.11],
		pelvic: true,
		tail: [0.2, 0.17, 0.2, 0.17],
		tint: [1, 1, 1],
		finTint: [0.92, 0.94, 1.0],
	},
	// Atlantic mackerel: streamlined, green-blue back with dark wavy tiger bars, silver flanks
	mackerel: {
		girth: 0.085,
		snout: 0.17,
		point: 0.6,
		taperFrom: 0.45,
		pec: [0.22, 0.27, 0.33, 0.06],
		pelvic: false,
		tail: [0.15, 0.14, 0.15, 0.14],
		tint: [0.4, 0.8, 0.76],
		finTint: [0.55, 0.76, 0.78],
		flank: true,
		pattern: { [P_WHITE]: [0.8, 0.88, 0.9], [P_BLACK]: [0.1, 0.17, 0.2] },
	},
	// cod: chunky, olive-brown and mottled, pale lateral line, chin barbel, three dorsal fins
	cod: {
		girth: 0.125,
		snout: 0.2,
		point: 0.25,
		taperFrom: 0.4,
		pec: [0.2, 0.26, 0.34, 0.1],
		pelvic: true,
		tail: [0.12, 0.12, 0.12, 0.12],
		tint: [0.78, 0.68, 0.46],
		finTint: [0.7, 0.62, 0.44],
		pattern: { [P_BLACK]: [0.44, 0.35, 0.21], [P_WHITE]: [0.97, 0.94, 0.82] },
	},
};

export const SPECIES_CODE: Array<FishSpecies> = ["hammerhead", "leopard", "reef", "koi", "minnow", "kodama", "saury", "tuna", "mackerel", "cod", "rainbow"];

/** fish field green channel: species ×22 (+ koi variety ×3) + 8, kept below the frog code */
export const SPECIES_STEP = 22;

export const speciesG = (sp: FishSpecies, variety = 0) => SPECIES_CODE.indexOf(sp) * SPECIES_STEP + 8 + variety * 3;

/** species drawn with the koi body (rounded fans, flowing tail, barbels) */
export const koiLike = (s: FishSpecies) => s === "koi" || s === "kodama";

export const NEW_SPECIES: Array<NewFishSpecies> = ["kodama", "saury", "tuna", "mackerel", "cod"];
export const KOI_VARIETIES: Array<KoiVariety> = ["kohaku", "sanke", "showa", "ogon", "shiro", "aka", "karasu"];

// koi body base colour per variety, and pattern colours (flag ids in the blue channel)
export const KOI_BASE: Record<KoiVariety, RGB> = {
	kohaku: [1.0, 0.97, 0.93],
	sanke: [1.0, 0.97, 0.93],
	showa: [0.26, 0.26, 0.28],
	ogon: [1.0, 0.8, 0.42],
	shiro: [1.0, 0.98, 0.96],
	aka: [0.84, 0.16, 0.11],
	karasu: [0.36, 0.36, 0.41],
};

/** fin colour per variety (translucent butterfly fins take the body colour) */
export const KOI_FIN_TINT: Partial<Record<KoiVariety, RGB>> = {
	aka: [0.92, 0.34, 0.27],
	karasu: [0.44, 0.45, 0.5],
};

export const PATTERN_TINT: Record<number, RGB> = {
	[P_RED]: [1.0, 0.36, 0.2],
	[P_WHITE]: [1.0, 0.98, 0.95],
	[P_BLACK]: [0.22, 0.22, 0.24],
	[P_GOLD]: [1.0, 0.78, 0.4],
};

export const KOI_FIN: RGB = [0.86, 0.88, 0.92];

/** Half body width as a fraction of length, s = 0 (snout) .. 1 (tail tip). */
export function bodyHalfWidth(s: number, species: FishSpecies) {
	const sh = SHAPES[species];
	const u = clamp(s / sh.snout, 0, 1);
	// rounded (koi) to pointed (reef shark) nose
	const head = lerp(Math.sqrt(u), Math.pow(u, 0.85), sh.point);
	const taper = 1 - smoothstep(sh.taperFrom, 0.9, s) * 0.84;
	return sh.girth * (lerp(0.3, 0.08, sh.point) + lerp(0.7, 0.92, sh.point) * head) * taper;
}

/** rainbow fish: body flags (blue channel) mark where along the body a cell is, in RAINBOW_BANDS bands */
export const RAINBOW_BANDS = 8;
export const rainbowFlag = (k: number) => 30 + k * 24;
export const rainbowBand = (flag: number) => clamp(Math.round((flag - 30) / 24), 0, RAINBOW_BANDS - 1);
/** a saturated-but-soft spectrum, 64 steps (no allocation per cell) */
const RAINBOW_LUT: Array<RGB> = Array.from({ length: 64 }, (_, k) => {
	const h = (k / 64) * 6;
	const x = 1 - Math.abs((h % 2) - 1);
	const [r, g, b] = h < 1 ? [1, x, 0] : h < 2 ? [x, 1, 0] : h < 3 ? [0, 1, x] : h < 4 ? [0, x, 1] : h < 5 ? [x, 0, 1] : [1, 0, x];
	// pastel a touch, so it sits with the rest of the palette
	return [0.28 + 0.72 * r, 0.28 + 0.72 * g, 0.28 + 0.72 * b];
});
/** colour at hue u (any real; wraps) */
export const rainbowRgb = (u: number): RGB => RAINBOW_LUT[(((Math.floor(u * 64) % 64) + 64) % 64)];

export const isShark = (s: FishSpecies) => s === "hammerhead" || s === "leopard" || s === "reef";

export const MOTION: Record<FishSpecies, Motion> = {
	hammerhead: {
		cruise: [52, 80],
		burstMul: 1.3,
		accel: 10,
		glideTau: 6,
		turnRadius: 0.5,
		angAccel: 0.7,
		beatBase: 0.25,
		beatGain: 3.2,
		beatMax: 1.5,
		amp: 0.085,
		waveLen: 0.85,
		stiffness: 1.35,
		burstGlide: false,
		hoverChance: 0,
		wander: 0.35,
	},
	leopard: {
		cruise: [45, 70],
		burstMul: 1.3,
		accel: 10,
		glideTau: 6,
		turnRadius: 0.45,
		angAccel: 0.8,
		beatBase: 0.25,
		beatGain: 3.2,
		beatMax: 1.5,
		amp: 0.095,
		waveLen: 0.8,
		stiffness: 1.25,
		burstGlide: false,
		hoverChance: 0,
		wander: 0.35,
	},
	reef: {
		cruise: [52, 82],
		burstMul: 1.3,
		accel: 10,
		glideTau: 6,
		turnRadius: 0.5,
		angAccel: 0.7,
		beatBase: 0.25,
		beatGain: 3.2,
		beatMax: 1.5,
		amp: 0.085,
		waveLen: 0.85,
		stiffness: 1.35,
		burstGlide: false,
		hoverChance: 0,
		wander: 0.35,
	},
	koi: {
		cruise: [26, 42],
		burstMul: 2.5,
		accel: 85,
		glideTau: 1.7,
		turnRadius: 0.4,
		angAccel: 2.0,
		beatBase: 0.3,
		beatGain: 4.2,
		beatMax: 3.2,
		amp: 0.1,
		waveLen: 0.75,
		stiffness: 1.7,
		burstGlide: true,
		hoverChance: 0.3,
		wander: 0.6,
	},
	minnow: {
		cruise: [58, 84],
		burstMul: 2.2,
		accel: 320,
		glideTau: 0.75,
		turnRadius: 0.5,
		angAccel: 6,
		beatBase: 0.6,
		beatGain: 3.4,
		beatMax: 7,
		amp: 0.07,
		waveLen: 0.8,
		stiffness: 2.2,
		burstGlide: true,
		hoverChance: 0,
		wander: 1.1,
	},
	// drifting spirits: slow, often hovering, soft gentle beats
	kodama: {
		cruise: [14, 24],
		burstMul: 1.8,
		accel: 40,
		glideTau: 2.4,
		turnRadius: 0.45,
		angAccel: 1.4,
		beatBase: 0.25,
		beatGain: 3.0,
		beatMax: 2.2,
		amp: 0.085,
		waveLen: 0.75,
		stiffness: 1.6,
		burstGlide: true,
		hoverChance: 0.5,
		wander: 0.45,
	},
	// needle-thin and quick, long glides between flicks
	saury: {
		cruise: [78, 108],
		burstMul: 1.7,
		accel: 300,
		glideTau: 1.3,
		turnRadius: 0.6,
		angAccel: 4.5,
		beatBase: 0.8,
		beatGain: 3.4,
		beatMax: 8,
		amp: 0.055,
		waveLen: 1.0,
		stiffness: 1.7,
		burstGlide: true,
		hoverChance: 0,
		wander: 0.6,
	},
	// thunniform: rigid body, the beat is all in the tail; fast steady cruising, wide turns
	tuna: {
		cruise: [74, 98],
		burstMul: 1.25,
		accel: 28,
		glideTau: 6,
		turnRadius: 0.75,
		angAccel: 0.8,
		beatBase: 0.7,
		beatGain: 3.0,
		beatMax: 3.2,
		amp: 0.05,
		waveLen: 0.9,
		stiffness: 3.2,
		burstGlide: false,
		hoverChance: 0,
		wander: 0.3,
	},
	// rainbow fish: quick little darts and glides
	rainbow: {
		cruise: [44, 62],
		burstMul: 2.0,
		accel: 180,
		glideTau: 1.2,
		turnRadius: 0.45,
		angAccel: 5,
		beatBase: 0.8,
		beatGain: 3.6,
		beatMax: 7,
		amp: 0.07,
		waveLen: 0.85,
		stiffness: 2.0,
		burstGlide: true,
		hoverChance: 0.1,
		wander: 0.7,
	},
	mackerel: {
		cruise: [62, 88],
		burstMul: 1.8,
		accel: 220,
		glideTau: 1.0,
		turnRadius: 0.5,
		angAccel: 5,
		beatBase: 0.6,
		beatGain: 3.4,
		beatMax: 6,
		amp: 0.065,
		waveLen: 0.85,
		stiffness: 2.2,
		burstGlide: true,
		hoverChance: 0,
		wander: 0.8,
	},
	// slow bottom cruiser: lazy beats, pauses near the floor
	cod: {
		cruise: [18, 30],
		burstMul: 1.6,
		accel: 40,
		glideTau: 2.6,
		turnRadius: 0.5,
		angAccel: 1.1,
		beatBase: 0.28,
		beatGain: 3.0,
		beatMax: 2.2,
		amp: 0.09,
		waveLen: 0.75,
		stiffness: 1.5,
		burstGlide: true,
		hoverChance: 0.4,
		wander: 0.4,
	},
};

export const MODE_AMP: Record<SwimMode, number> = { burst: 1.25, cruise: 0.85, glide: 0.1, hover: 0.3 };
