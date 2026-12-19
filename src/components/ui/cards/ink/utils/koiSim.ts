import { clamp, lerp, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { CURVE_NODES, KOI_LENGTH, NOSE } from "./koiRig.ts";

import type { SwimMode } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/types.ts";
import type { KoiJump } from "./koiJump.ts";
import type { KoiWave } from "./koiRig.ts";

/** One koi's swim state. Mutable on purpose: it is stepped 60 times a second and never rendered by React. */
export type KoiSim = KoiWave & {
	x: number;
	y: number;
	/** Radians, 0 faces +x, positive turns clockwise on screen. */
	heading: number;
	angVel: number;
	/** Speed in px/s, and the speed it swims toward. */
	v: number;
	vTarget: number;
	/** How hard it is swimming, 0 to 1. The tail beat and the push forward both come from this. */
	effort: number;
	/** Turn rate it is asking for, rad/s. The head follows this at once and the body catches up. */
	angWant: number;
	/** How sharp the turn ahead is, 0 to 1. A koi slows into a tight turn. */
	sharp: number;
	/** Slow drift of the aim, so a straight line is never quite straight. Radians. */
	meander: number;
	/** Rowing phase of the pectorals, and how strongly they row, 0 to 1. */
	finPhase: number;
	row: number;
	mode: SwimMode;
	modeLeft: number;
	/** This koi's cruise speed, px/s. */
	speed: number;
	/** Pixels per drawing unit, and the body length in pixels. */
	scale: number;
	length: number;
	beat: number;
	ampScale: number;
	/** Slowing-down strength, 0 to 1. Fans the fins. */
	brake: number;
	prevV: number;
	/** 0 near the surface, 1 deeper. Drives scale, opacity and the shadow gap. */
	depth: number;
	depthTarget: number;
	depthLeft: number;
	/** Wander target and how long until a new one. */
	tx: number;
	ty: number;
	retargetIn: number;
	/** Following the cursor right now. */
	curious: boolean;
	/** Seconds until it notices the cursor, or until a still cursor bores it. */
	attention: number;
	/** Where the cursor last did something worth a look. */
	seenX: number;
	seenY: number;
	jump: KoiJump | null;
};

/** The cursor over the card, in card pixels. */
export type Lure = { x: number; y: number };

export type Pond = { w: number; h: number; rng: () => number; lure: Lure | null };

/**
 * How a pond koi moves. Speeds are in body lengths per second, so a small and a large koi swim alike.
 *
 * Why not the ASCII koi's numbers: those are tuned for fish a third this size. At this size the same tail beat looks hurried.
 */
const KOI = {
	/** Cruise speed range. */
	cruise: [0.3, 0.42],
	/** Burst speed over cruise speed. */
	burst: [1.6, 2.3],
	/** Coasting time constant at cruise speed, seconds. Water drags harder on a fast koi and lets a slow one drift. */
	coast: 1.7,
	/** Hardest push a tail can give, body lengths per second squared. */
	push: 1.2,
	/** Beats per second: idle, per body length per second, and for effort. Cruising covers about half a body length per beat. */
	beat: [0.25, 0.8, 0.7],
	beatMax: 2.2,
	/** Tightest turn, in body lengths, and how quickly the turn rate answers, seconds. */
	turnRadius: 0.5,
	turnLag: 0.32,
} as const;

/** How a koi follows the cursor. Distances are in body lengths, times in seconds. */
const CURIOUS = {
	/** Nose to cursor when it has arrived: close enough to look, too far to touch. */
	stop: 0.22,
	/** Top speed on the way over, times cruise. */
	hurry: 2.6,
	/** Seconds before it notices the cursor. */
	notice: [0.25, 0.9],
	/** How long a cursor that holds still stays interesting, and how long the koi then wanders off. */
	patience: [6, 11],
	sulk: [6, 12],
	/** A nudge this big keeps it interested. One this big wins back a bored koi. */
	nudge: 0.15,
	tempt: 0.6,
} as const;

/** Tail-tip reach of a full stroke, in drawing units: a tenth of the body to each side. */
export const TAIL_AMP = 0.1 * KOI_LENGTH;

/** The tightest curl of the spine, in radians per drawing unit: a circle just over half a body length in radius. */
export const MAX_CURL = 1 / 68;

/** How much each part of the body takes part in a curl, nose to tail tip. The flank bends most and the tail fin least. */
const FLEX = [0.5, 0.8, 1, 1, 1, 0.9, 0.7, 0.5] as const;

/**
 * A new koi somewhere in the pond, already moving.
 *
 * @example
 * ```ts
 * const sim = createKoiSim(pond, 0);
 * ```
 */
export function createKoiSim(pond: Pond, index: number): KoiSim {
	const { w, h, rng } = pond;
	const fit = clamp(w / 900, 0.62, 1);
	const scale = (index === 1 ? lerp(0.78, 0.92, rng()) : lerp(1.1, 1.38, rng())) * fit;
	const length = KOI_LENGTH * scale;
	const speed = length * lerp(KOI.cruise[0], KOI.cruise[1], rng());
	return {
		x: w * lerp(0.25, 0.75, rng()),
		y: h * lerp(0.35, 0.7, rng()),
		heading: rng() * Math.PI * 2,
		angVel: 0,
		v: speed,
		vTarget: speed,
		effort: 0.2,
		angWant: 0,
		sharp: 0,
		meander: rng() * Math.PI * 2,
		finPhase: rng() * Math.PI * 2,
		row: 0,
		mode: "cruise",
		modeLeft: lerp(1, 3, rng()),
		speed,
		scale,
		length,
		beat: 1,
		ampScale: 0.6,
		brake: 0,
		prevV: speed,
		depth: rng(),
		depthTarget: rng(),
		depthLeft: lerp(3, 8, rng()),
		tx: w / 2,
		ty: h / 2,
		retargetIn: 0,
		curious: false,
		attention: 0.6,
		seenX: 0,
		seenY: 0,
		jump: null,
		amp: 0,
		phase: rng() * Math.PI * 2,
		curve: new Float64Array(CURVE_NODES),
		pecR: 0,
		pecL: 0,
		dipR: 0,
		dipL: 0,
		pel: 0,
	};
}

/** A few strokes, then a long glide, with stretches of steady cruising and the odd rest in between. */
function nextMode(k: KoiSim, rng: () => number): void {
	const roll = rng();
	const from = k.mode;
	if (from === "burst" || (from === "cruise" && roll < 0.5)) {
		k.mode = "glide";
		k.modeLeft = lerp(1.1, 2.4, rng());
	} else if (from === "glide" && roll < 0.14) {
		k.mode = "hover";
		k.vTarget = k.length * lerp(0.03, 0.06, rng());
		k.modeLeft = lerp(2, 4.5, rng());
	} else if (from === "glide" && roll < 0.6) {
		k.mode = "cruise";
		k.vTarget = k.speed * lerp(0.85, 1.15, rng());
		k.modeLeft = lerp(2.5, 6, rng());
	} else {
		k.mode = "burst";
		k.vTarget = k.speed * lerp(KOI.burst[0], KOI.burst[1], rng());
		k.modeLeft = lerp(1, 1.9, rng());
	}
}

/** Water drag at speed `v`, px/s². */
function drag(k: KoiSim, v: number): number {
	return (v / KOI.coast) * (0.35 + (0.65 * v) / k.speed);
}

/**
 * Speed through the swim cycle: the tail pushes, the water drags.
 *
 * Why a push and not an eased speed: a koi surges a little on each stroke and loses way between them, and its tail works hardest
 * before it is fast, not after. Both fall out of this, and neither does from a curve drawn between two speeds.
 */
export function stepSpeed(k: KoiSim, dt: number, rng: () => number): void {
	k.modeLeft -= dt;
	if (k.modeLeft <= 0) nextMode(k, rng);
	const most = k.length * KOI.push;
	const want = k.vTarget * (1 - 0.4 * k.sharp);
	const need = k.mode === "glide" ? 0 : clamp((drag(k, want) + (want - k.v) * 1.6) / most, 0, 1);
	k.effort += (need - k.effort) * (1 - Math.exp(-dt / 0.22));
	// Two pushes per beat, one for each sweep of the tail.
	const pulse = 1 + 0.5 * Math.cos(2 * k.phase - 1);
	k.v = Math.max(0, k.v + (k.effort * most * pulse - drag(k, k.v)) * dt);
}

/** The margin a koi keeps from the card's edges, px. */
function wallMargin(k: KoiSim, pond: Pond): { mx: number; my: number } {
	return { mx: Math.max(k.length * 0.55, pond.w * 0.06), my: Math.max(k.length * 0.35, pond.h * 0.12) };
}

/**
 * Decide whether the cursor is worth a look: notice it after a beat, lose interest if it holds still, come back when it moves.
 *
 * Why it gets bored: a koi pinned to a parked cursor reads as a widget. One that looks, leaves and returns reads as an animal.
 */
function stepInterest(k: KoiSim, dt: number, { lure, rng }: Pond): void {
	if (lure === null) {
		if (k.curious) {
			k.curious = false;
			k.mode = "glide";
			k.modeLeft = lerp(0.6, 1.4, rng());
			k.retargetIn = 0;
		}
		k.attention = lerp(CURIOUS.notice[0], CURIOUS.notice[1], rng());
		return;
	}
	const moved = Math.hypot(lure.x - k.seenX, lure.y - k.seenY) / k.length;
	if (!k.curious) {
		if (moved > CURIOUS.tempt) k.attention = Math.min(k.attention, CURIOUS.notice[1]);
		k.attention -= dt;
		if (k.attention > 0) return;
		k.curious = true;
	} else if (moved <= CURIOUS.nudge) {
		// Only a koi that has arrived gets bored. One still on its way keeps coming.
		if (k.mode === "hover") k.attention -= dt;
		if (k.attention > 0) return;
		k.curious = false;
		k.attention = lerp(CURIOUS.sulk[0], CURIOUS.sulk[1], rng());
		k.mode = "burst";
		k.vTarget = k.speed * 1.3;
		k.modeLeft = lerp(0.8, 1.4, rng());
		k.retargetIn = 0;
		return;
	}
	k.seenX = lure.x;
	k.seenY = lure.y;
	k.attention = lerp(CURIOUS.patience[0], CURIOUS.patience[1], rng());
}

/** Swim up to the cursor and stop with the nose just short of it. Sets the target, the pace and the mode; `steer` does the rest. */
function approach(k: KoiSim, dt: number, pond: Pond, lure: Lure): void {
	const L = k.length;
	const { mx, my } = wallMargin(k, pond);
	k.tx = clamp(lure.x, Math.min(mx, pond.w / 2), Math.max(pond.w - mx, pond.w / 2));
	k.ty = clamp(lure.y, Math.min(my, pond.h / 2), Math.max(pond.h - my, pond.h / 2));
	const nose = L * (NOSE / KOI_LENGTH);
	const gap = Math.hypot(k.tx - k.x - Math.cos(k.heading) * nose, k.ty - k.y - Math.sin(k.heading) * nose) / L - CURIOUS.stop;
	// Two thresholds, so it does not flicker between swimming and hovering at the edge of one.
	k.mode = gap < (k.mode === "hover" ? 0.7 : 0.25) ? "hover" : "cruise";
	k.modeLeft = 1;
	k.vTarget = clamp(gap * L * 0.8, 0, k.speed * CURIOUS.hurry);
	// Water alone stops a koi too late. The pectorals brake, and `bodyUpdate` flares them when it sees the speed drop.
	if (k.v > k.vTarget) k.v += (k.vTarget - k.v) * (1 - Math.exp(-dt / 0.6));
	// Up to the surface for a better look.
	k.depthTarget = 0;
	k.depthLeft = 1;
}

/**
 * Steer toward the wander target with a capped turn rate and turn acceleration, and look ahead to turn off the walls early.
 * `others` keeps two koi from swimming through each other.
 */
export function steer(k: KoiSim, dt: number, pond: Pond, others: ReadonlyArray<KoiSim>, turnBoost = 1): void {
	const { w, h, rng } = pond;
	const L = k.length;
	k.retargetIn -= dt;
	if (!k.curious && (k.retargetIn <= 0 || Math.hypot(k.tx - k.x, k.ty - k.y) < L * 0.5)) {
		k.tx = w * lerp(0.15, 0.85, rng());
		k.ty = h * lerp(0.3, 0.75, rng());
		k.retargetIn = lerp(4, 9, rng());
	}
	const hx = Math.cos(k.heading);
	const hy = Math.sin(k.heading);
	const toward = Math.hypot(k.tx - k.x, k.ty - k.y) || 1;
	// With the cursor on its back there is no way to face it. The koi holds its line instead of chasing its own middle.
	const face = k.curious ? clamp((toward / L - 0.2) / 0.25, 0, 1) : 1;
	let dx = lerp(hx, (k.tx - k.x) / toward, face);
	let dy = lerp(hy, (k.ty - k.y) / toward, face);
	// Look ahead and lean off the walls, harder the closer the look-ahead point is to leaving.
	// A curious koi is about to stop, so it may come closer to the edge than one passing through.
	const look = k.curious ? L * 0.45 + k.v * 0.6 : L * 0.8 + k.v * 1.5;
	const qx = k.x + hx * look;
	const qy = k.y + hy * look;
	const { mx, my } = wallMargin(k, pond);
	const ex = qx < mx ? (mx - qx) / look : qx > w - mx ? (w - mx - qx) / look : 0;
	const ey = qy < my ? (my - qy) / look : qy > h - my ? (h - my - qy) / look : 0;
	dx += ex * 4;
	dy += ey * 4;
	for (const other of others) {
		const ox = k.x - other.x;
		const oy = k.y - other.y;
		const gap = Math.hypot(ox, oy) || 1;
		if (gap < L * 1.1) {
			dx += (ox / gap) * (1 - gap / (L * 1.1)) * 1.5;
			dy += (oy / gap) * (1 - gap / (L * 1.1)) * 1.5;
		}
	}
	k.meander += dt * 0.9;
	const wander = (k.curious ? 0.25 : 1) * (0.22 * Math.sin(k.meander) + 0.14 * Math.sin(k.meander * 0.43 + 1));
	const err = wrapAngle(Math.atan2(dy, dx) + wander - k.heading);
	// A tight turn needs speed. A hovering koi still pivots, slowly.
	// Near a wall the turn gets urgent: a koi about to hit the glass turns tighter than one idling toward a target.
	const urgency = turnBoost * (1 + 1.2 * Math.min(1, Math.hypot(ex, ey) * 2));
	const maxW = (Math.max(k.v, k.speed * 0.5) / (KOI.turnRadius * L)) * urgency;
	// Eases into its limit instead of hitting it, so a long turn swells and fades.
	k.angWant = maxW * Math.tanh((err * 1.3) / maxW);
	k.angVel += (k.angWant - k.angVel) * (1 - Math.exp(-dt / (KOI.turnLag / Math.max(1, turnBoost))));
	k.sharp += (clamp(Math.abs(err) / 1.8, 0, 1) - k.sharp) * (1 - Math.exp(-dt / 0.4));
	k.heading += k.angVel * dt;
	k.x += Math.cos(k.heading) * k.v * dt;
	k.y += Math.sin(k.heading) * k.v * dt;
}

/**
 * Pass the turn down the body: the head curls first, then each part follows the one ahead of it.
 *
 * Why a chain: the tail of a swimming koi goes where its head went. Curling the whole body at once reads as a bent toy,
 * and this also gives the S-shape a koi shows when it leaves one turn for another. `curl` is in radians per drawing unit.
 */
export function stepCurve(k: KoiSim, curl: number, dt: number, speed = k.v): void {
	const { curve, length } = k;
	const follow = 1 - Math.exp(-dt * (CURVE_NODES - 1) * (speed / length + 0.6));
	let ahead = clamp(curl, -MAX_CURL, MAX_CURL);
	for (let i = 0; i < CURVE_NODES; i++) {
		const flex = FLEX[i] ?? 1;
		const now = curve[i] ?? 0;
		curve[i] = now + (ahead * flex - now) * follow;
		// Read before this step, so a turn travels one node at a time.
		ahead = now / flex;
	}
}

/**
 * Tail beat, body curl, fins and depth, from the effort, speed and turn rate this step produced.
 *
 * Why the beat follows effort as well as speed: a koi that starts from rest sweeps wide and quick before it moves,
 * and one that glides holds its tail still however fast it is going.
 */
export function bodyUpdate(k: KoiSim, dt: number, rng: () => number, beatMax: number = KOI.beatMax): void {
	const gliding = k.mode === "glide";
	const hovering = k.mode === "hover";
	const pace = k.v / k.length;
	const beatTarget = gliding ? KOI.beat[0] : Math.min(beatMax, KOI.beat[0] + KOI.beat[1] * pace + KOI.beat[2] * k.effort);
	const ampTarget = gliding ? 0.07 : Math.min(1.25, 0.2 + 1.1 * Math.sqrt(k.effort) + 0.15 * k.sharp);
	k.beat += (beatTarget - k.beat) * (1 - Math.exp(-dt / 0.3));
	k.ampScale += (ampTarget - k.ampScale) * (1 - Math.exp(-dt / 0.4));
	k.phase += dt * Math.PI * 2 * k.beat;
	k.amp = TAIL_AMP * k.ampScale;
	// The curl of the circle it is swimming, from turn rate over speed. A slow koi still curls to pivot.
	stepCurve(k, k.angWant / (Math.max(pace, 0.45) * KOI_LENGTH), dt);
	const decel = dt > 0 ? (k.prevV - k.v) / dt : 0;
	k.prevV = k.v;
	const brakeTarget = clamp((decel / k.length - 0.15) * 2.5, 0, 1);
	k.brake += (brakeTarget - k.brake) * (1 - Math.exp(-dt / 0.2));
	// Pectorals: tucked to swim, held out like wings to glide, rowing one after the other to hover.
	// The one on the inside of a turn flares to pivot the koi. Fins ease toward their pose, so they trail the body a little.
	k.finPhase += dt * Math.PI * 2 * 0.75;
	k.row += ((hovering ? 1 : gliding ? 0.2 : 0.08) - k.row) * (1 - Math.exp(-dt / 0.5));
	const hold = hovering ? 0.55 : gliding ? 0.45 : 0.16;
	const fan = (side: number): number =>
		clamp(hold + k.brake * 0.5 + Math.max(0, side * k.angWant) * 0.5 + 0.28 * k.row * Math.sin(k.finPhase + (side > 0 ? 0 : 2.6)), 0, 1);
	const dip = (side: number): number => k.row * (0.5 + 0.5 * Math.cos(k.finPhase + (side > 0 ? 0 : 2.6)));
	const finEase = 1 - Math.exp(-dt / 0.2);
	k.pecR += (fan(1) - k.pecR) * finEase;
	k.pecL += (fan(-1) - k.pecL) * finEase;
	k.dipR += (dip(1) - k.dipR) * finEase;
	k.dipL += (dip(-1) - k.dipL) * finEase;
	k.pel += (clamp((gliding || hovering ? 0.35 : 0.1) + k.brake * 0.6, 0, 1) - k.pel) * finEase;
	k.depthLeft -= dt;
	if (k.depthLeft <= 0) {
		k.depthTarget = rng();
		k.depthLeft = lerp(4, 8, rng());
	}
	k.depth += (k.depthTarget - k.depth) * Math.min(1, dt / 3);
}

/**
 * One ordinary swim step.
 *
 * @example
 * ```ts
 * stepSwim(sim, 1 / 60, pond, []);
 * ```
 */
export function stepSwim(k: KoiSim, dt: number, pond: Pond, others: ReadonlyArray<KoiSim>): void {
	stepInterest(k, dt, pond);
	if (k.curious && pond.lure !== null) approach(k, dt, pond, pond.lure);
	stepSpeed(k, dt, pond.rng);
	steer(k, dt, pond, others, k.curious ? 2 : 1);
	bodyUpdate(k, dt, pond.rng);
}
