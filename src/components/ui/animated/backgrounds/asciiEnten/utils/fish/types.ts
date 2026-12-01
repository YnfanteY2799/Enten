import type { FishSpecies, KoiVariety } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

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
	circle?: {
		cx: number;
		cy: number;
		rx: number;
		ry: number;
		ang: number;
		lane: number;
		dir: 1 | -1 /** px/s along the ring (default 46) */;
		spd?: number /** the small egg's pair (a rebuilt engine lets them go) */;
		nest?: boolean;
	};
	/**
	 * the opening animation (intro.ts) is bringing this fish in: it follows a scripted path (a curve from off-screen to
	 * where it settles, or a spiral onto the Enten ring) instead of steering. t counts up from −delay.
	 */
	arrive?: {
		t: number;
		dur: number;
		kind: "curve" | "spiral" | "vortex" | "twister";
		sx: number;
		sy: number;
		cx: number;
		cy: number;
		hx: number;
		hy: number;
		/** share of the path covered at constant speed (the rest is a fast dart that eases out) */
		a: number;
		/** spiral: turns made, and which way */
		spin: number;
		dir: 1 | -1;
		/** seconds until the next wake ripple, and whether it has entered the view yet */
		wake: number;
		entered: boolean;
		/** it has started its run (until then it waits, off-screen or hidden) */
		live: boolean;
		/** it waits out of sight and appears at the start of its path */
		hide: boolean;
		/** the home moves (an Enten koi's slot): the curve's bend is `bend`, its control point follows */
		follow: boolean;
		bend: number;
	};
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
