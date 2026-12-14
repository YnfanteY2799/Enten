import { MODE_AMP, MOTION } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/speciesMotion.ts";
import { clamp, lerp, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { KOI_LENGTH } from "./koiRig.ts";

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
	/** Speed in px/s, the target it eases to, and the speed spring's own velocity. */
	v: number;
	vTarget: number;
	accV: number;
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
	jump: KoiJump | null;
};

export type Pond = { w: number; h: number; rng: () => number };

/** The pond's own koi tuning from the ASCII background, so both koi in Enten swim alike. */
const KOI = MOTION.koi;

/** Tail-root amplitude at an amplitude scale of 1, in drawing units. */
export const TAIL_AMP = KOI.amp * 0.9 * KOI_LENGTH;

/** How the body-length speeds below map to the ASCII koi's px/s, which were tuned on cells about a third the size. */
const CRUISE_BL: [number, number] = [0.3, 0.42];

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
	const speed = length * lerp(CRUISE_BL[0], CRUISE_BL[1], rng());
	return {
		x: w * lerp(0.25, 0.75, rng()),
		y: h * lerp(0.35, 0.7, rng()),
		heading: rng() * Math.PI * 2,
		angVel: 0,
		v: speed,
		vTarget: speed,
		accV: 0,
		mode: "cruise",
		modeLeft: lerp(1, 3, rng()),
		speed,
		scale,
		length,
		beat: 1,
		ampScale: MODE_AMP.cruise,
		brake: 0,
		prevV: speed,
		depth: rng(),
		depthTarget: rng(),
		depthLeft: lerp(3, 8, rng()),
		tx: w / 2,
		ty: h / 2,
		retargetIn: 0,
		jump: null,
		amp: 0,
		phase: rng() * Math.PI * 2,
		bend: 0,
		pecR: 0,
		pecL: 0,
		pel: 0,
	};
}

/** Burst, glide, cruise, hover: the same cycle as the ASCII koi, with durations scaled to the card. */
function nextMode(k: KoiSim, rng: () => number): void {
	if (k.mode === "burst") {
		k.mode = "glide";
		k.modeLeft = lerp(1.1, 2.6, rng());
	} else if (k.mode === "glide" && rng() < KOI.hoverChance * 0.6) {
		k.mode = "hover";
		k.vTarget = k.length * lerp(0.02, 0.05, rng());
		k.modeLeft = lerp(2, 4, rng());
	} else if (k.mode === "glide" && rng() < 0.35) {
		k.mode = "cruise";
		k.vTarget = k.speed * lerp(0.8, 1.1, rng());
		k.modeLeft = lerp(1.5, 4, rng());
	} else {
		k.mode = "burst";
		k.vTarget = k.speed * KOI.burstMul * lerp(0.7, 1, rng());
		k.modeLeft = lerp(0.8, 1.4, rng());
	}
}

/** Speed through the swim cycle: a damped spring toward the target, and a long coast while gliding. */
export function stepSpeed(k: KoiSim, dt: number, rng: () => number): void {
	k.modeLeft -= dt;
	if (k.modeLeft <= 0) nextMode(k, rng);
	if (k.mode === "glide") {
		k.v *= Math.exp(-dt / KOI.glideTau);
		k.accV *= Math.exp(-dt * 4);
		return;
	}
	const wn = 2;
	k.accV = clamp(k.accV + (wn * wn * (k.vTarget - k.v) - 2 * wn * k.accV) * dt, -k.length, k.length);
	k.v = Math.max(0, k.v + k.accV * dt);
}

/**
 * Steer toward the wander target with a capped turn rate and turn acceleration, and look ahead to turn off the walls early.
 * `others` keeps two koi from swimming through each other.
 */
export function steer(k: KoiSim, dt: number, pond: Pond, others: ReadonlyArray<KoiSim>, turnBoost = 1): void {
	const { w, h, rng } = pond;
	const L = k.length;
	k.retargetIn -= dt;
	if (k.retargetIn <= 0 || Math.hypot(k.tx - k.x, k.ty - k.y) < L * 0.5) {
		k.tx = w * lerp(0.15, 0.85, rng());
		k.ty = h * lerp(0.3, 0.75, rng());
		k.retargetIn = lerp(4, 9, rng());
	}
	const hx = Math.cos(k.heading);
	const hy = Math.sin(k.heading);
	const toward = Math.hypot(k.tx - k.x, k.ty - k.y) || 1;
	let dx = (k.tx - k.x) / toward;
	let dy = (k.ty - k.y) / toward;
	// Look ahead and lean off the walls, harder the closer the look-ahead point is to leaving.
	const look = L * 0.8 + k.v * 1.5;
	const qx = k.x + hx * look;
	const qy = k.y + hy * look;
	const mx = Math.max(L * 0.55, w * 0.06);
	const my = Math.max(L * 0.35, h * 0.12);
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
	const err = wrapAngle(Math.atan2(dy, dx) - k.heading);
	// A tight turn needs speed. A hovering koi still pivots, slowly.
	// Near a wall the turn gets urgent: a koi about to hit the glass turns tighter than one idling toward a target.
	const urgency = turnBoost * (1 + 2 * Math.min(1, Math.hypot(ex, ey) * 2));
	const maxW = (Math.max(k.v, k.speed * 0.5) / (KOI.turnRadius * L)) * urgency;
	const target = clamp(err * 1.6, -maxW, maxW);
	const aa = KOI.angAccel * urgency;
	k.angVel += clamp(target - k.angVel, -aa * dt, aa * dt);
	k.heading += k.angVel * dt;
	k.x += Math.cos(k.heading) * k.v * dt;
	k.y += Math.sin(k.heading) * k.v * dt;
}

/**
 * Tail beat, body wave, turn bend, fins and depth, from the speed and turn rate this step produced.
 *
 * Why frequency from speed and amplitude from the mode: that is how a koi swims. It beats faster to go faster,
 * and a gliding koi holds its tail nearly still while it coasts.
 */
export function bodyUpdate(k: KoiSim, dt: number, rng: () => number, beatMax = KOI.beatMax): void {
	const gliding = k.mode === "glide";
	const beatTarget = Math.min(beatMax, KOI.beatBase + (KOI.beatGain * 0.55 * k.v) / k.length) * (gliding ? 0.45 : 1);
	const ampTarget = MODE_AMP[k.mode] + Math.min(0.2, Math.abs(k.angVel) * 0.15);
	k.beat += (beatTarget - k.beat) * Math.min(1, dt * 3);
	k.ampScale += (ampTarget - k.ampScale) * Math.min(1, dt / 0.35);
	k.phase += dt * Math.PI * 2 * k.beat;
	k.amp = TAIL_AMP * k.ampScale;
	k.bend += (clamp(k.angVel * 0.8, -1, 1) - k.bend) * Math.min(1, dt * 5);
	const decel = dt > 0 ? (k.prevV - k.v) / dt : 0;
	k.prevV = k.v;
	k.brake += (clamp(decel / (k.length * 0.25), 0, 1) + (k.mode === "hover" ? 0.4 : 0) - k.brake) * Math.min(1, dt * 5);
	// The fin on the inside of a turn flares to pivot the koi. Fins ease toward their pose, so they trail the body a little.
	const scull = k.mode === "hover" ? 0.18 * Math.sin(k.phase * 0.5) : 0;
	const fan = (side: number): number => clamp(0.15 + k.brake * 0.85 + Math.max(0, side * k.angVel) * 0.9 + side * scull, 0, 1);
	const finEase = Math.min(1, dt / 0.12);
	k.pecR += (fan(1) - k.pecR) * finEase;
	k.pecL += (fan(-1) - k.pecL) * finEase;
	k.pel += (clamp(k.brake * 0.8, 0, 1) - k.pel) * finEase;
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
	stepSpeed(k, dt, pond.rng);
	steer(k, dt, pond, others);
	bodyUpdate(k, dt, pond.rng);
}
