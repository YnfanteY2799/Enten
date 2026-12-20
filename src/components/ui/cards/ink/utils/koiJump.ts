import { clamp, lerp, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { bodyUpdate, MAX_CURL, stepCurve, stepSpeed, steer, stepSwim, TAIL_AMP } from "./koiSim.ts";

import type { KoiSim, Pond } from "./koiSim.ts";

/** `approach`: swim to the take-off spot. `rise`: the run-up. `flight`: in the air. `dive`: back under, shedding speed. */
export type JumpPhase = "approach" | "rise" | "flight" | "dive";

export type KoiJump = {
	phase: JumpPhase;
	/** Seconds in this phase. */
	t: number;
	/** Gravity (px/s²), apex height above the card edge (px) and the launch velocity. */
	g: number;
	clear: number;
	vx: number;
	vy: number;
	/** Speed and heading when the run-up started. */
	v0: number;
	/** Where the approach heads. */
	tx: number;
	ty: number;
};

/** One splash, stamped in scene-clock seconds so the overlay can age it from the same clock. */
/** `g` is the jump's own gravity, so the droplets fall exactly like the koi does. */
export type SplashEvent = { kind: "exit" | "entry"; x: number; at: number; vx: number; vy: number; size: number; g: number };

/** The run-up: long enough to read as a koi gathering speed, short enough to stay a flick. */
export const JUMP_RISE = 0.4;
/** The brief's cap: no part of the koi is out of the card for longer than this. */
export const MAX_OUT = 0.95;
/** An approach that cannot reach its spot gives up and jumps from wherever it is. */
const APPROACH_MAX = 4;
/** Water drag time constant after re-entry. Short: water stops a koi fast. */
const WATER_TAU = 0.16;

/**
 * Gravity and apex height for a koi of length `L`.
 *
 * Why derived, not tuned: the slowest part to leave and come back is a whole body sticking straight up, out to its full length past the centre.
 * Picking g so that part's flight lasts `MAX_OUT` keeps any jump under the cap, at any card size. The centre itself is out for about 0.7 s.
 */
export function jumpGravity(L: number): { g: number; clear: number } {
	const clear = L * 0.5 + 8;
	// L * 0.6: half the length plus the half-width of a body that is not quite vertical.
	return { g: (8 * (clear + L * 0.6)) / (MAX_OUT * MAX_OUT), clear };
}

/** Start a jump: the koi first swims to a take-off spot under the top edge. */
export function startJump(k: KoiSim, pond: Pond): void {
	const { g, clear } = jumpGravity(k.length);
	// The jump steers itself. The koi looks for the cursor again once it is back under.
	k.curious = false;
	k.jump = {
		phase: "approach",
		t: 0,
		g,
		clear,
		vx: 0,
		vy: 0,
		v0: k.v,
		tx: clamp(k.x, pond.w * 0.3, pond.w * 0.7),
		// Deep enough that the run-up ends with the whole body still under, so all the time out of the card is ballistic.
		ty: Math.min(k.length * 1.3, pond.h * 0.8),
	};
}

const ease = (t: number): number => t * t;

/**
 * Step one koi: an ordinary swim, or the jump phase it is in. Splashes go out through `emit` the moment the centre crosses the top edge.
 *
 * Trap: phases switch on position, not a fixed timeline, so a slow approach or a tiny card never stretches the time in the air.
 *
 * @example
 * ```ts
 * stepKoi(sim, dt, pond, others, clock.get(), (splash) => splashes.push(splash));
 * ```
 */
export function stepKoi(k: KoiSim, dt: number, pond: Pond, others: ReadonlyArray<KoiSim>, now: number, emit: (splash: SplashEvent) => void): void {
	const jump = k.jump;
	const prevY = k.y;
	if (jump === null) {
		stepSwim(k, dt, pond, others);
		return;
	}
	jump.t += dt;
	const L = k.length;
	if (jump.phase === "approach") {
		k.mode = "cruise";
		k.modeLeft = 1;
		k.vTarget = k.speed * 1.5;
		k.tx = jump.tx;
		k.ty = jump.ty;
		k.retargetIn = 1;
		stepSpeed(k, dt, pond.rng);
		steer(k, dt, pond, others, 2);
		bodyUpdate(k, dt, pond.rng);
		// Go once there is room below the surface for a run-up and the koi is not heading down. A long wait jumps anyway.
		const ready = k.y > Math.min(L * 0.9, pond.h * 0.45) && Math.sin(k.heading) < 0.3 && jump.t > 0.3;
		if (ready || jump.t > APPROACH_MAX) {
			jump.phase = "rise";
			jump.t = 0;
			jump.v0 = k.v;
			const side = Math.sign(pond.w / 2 - k.x) || 1;
			jump.vx = side * Math.max(L * 1.2, Math.abs(pond.w / 2 - k.x) * 0.6);
			jump.vy = -Math.sqrt(2 * jump.g * (Math.max(L * 0.5, k.y - L * 0.4) + jump.clear));
		}
	} else if (jump.phase === "rise") {
		// The run-up: turn hard toward the launch line and speed up, beating fast.
		const u = Math.min(1, jump.t / JUMP_RISE);
		const turn = wrapAngle(Math.atan2(jump.vy, jump.vx) - k.heading);
		const rate = clamp(turn * 9, -7, 7);
		k.angVel = rate;
		k.angWant = rate;
		k.effort = 1;
		k.heading += rate * dt;
		k.v = lerp(jump.v0, Math.hypot(jump.vx, jump.vy) * 0.85, ease(u));
		k.x += Math.cos(k.heading) * k.v * dt;
		k.y += Math.sin(k.heading) * k.v * dt;
		k.mode = "burst";
		bodyUpdate(k, dt, pond.rng, 4);
		if (u >= 1 || k.y < L * 0.55) {
			jump.phase = "flight";
			jump.t = 0;
			// The last kick. Recompute the launch from where the koi really is, so the apex height stays exact.
			jump.vy = -Math.sqrt(2 * jump.g * (Math.max(L * 0.5, k.y) + jump.clear));
		}
	} else if (jump.phase === "flight") {
		jump.vy += jump.g * dt;
		k.x += jump.vx * dt;
		k.y += jump.vy * dt;
		const target = Math.atan2(jump.vy, jump.vx);
		const turn = wrapAngle(target - k.heading) * Math.min(1, dt / 0.05);
		k.angVel = dt > 0 ? turn / dt : 0;
		k.heading += turn;
		// One tail flick around the apex, otherwise the tail rides stiff with a little flex from the arc.
		const toApex = Math.abs(jump.vy) / jump.g;
		const flick = toApex < 0.16;
		k.phase += flick ? (dt * Math.PI * 2) / 0.32 : 0;
		k.ampScale += ((flick ? 1 : 0.25) - k.ampScale) * Math.min(1, dt / 0.08);
		k.amp = TAIL_AMP * k.ampScale;
		stepCurve(k, clamp(k.angVel * 0.14, -0.7, 0.7) * MAX_CURL, dt, L * 3);
		// Fins fold for the flight and fan out to brake as it comes down.
		const fan = jump.vy > 0 ? 0.85 : 0;
		const finEase = Math.min(1, dt / 0.1);
		k.pecR += (fan - k.pecR) * finEase;
		k.pecL += (fan - k.pecL) * finEase;
		k.dipR += (0 - k.dipR) * finEase;
		k.dipL += (0 - k.dipL) * finEase;
		k.pel += (fan * 0.7 - k.pel) * finEase;
		k.depth += (0 - k.depth) * Math.min(1, dt * 4);
		if (jump.vy > 0 && k.y >= 0) {
			jump.phase = "dive";
			jump.t = 0;
			k.v = Math.hypot(jump.vx, jump.vy);
			k.prevV = k.v;
			k.angVel = 0;
			k.effort = 0;
		}
	} else {
		// Under again: gravity is off. Once the whole body is in, water drag sheds the speed fast and the koi pulls out toward level.
		if (k.y > L * 0.5) k.v = Math.max(k.speed, k.v * Math.exp(-dt / WATER_TAU));
		k.tx = k.x + Math.cos(k.heading) * L * 2 + Math.sign(Math.cos(k.heading)) * L;
		k.ty = clamp(k.y, pond.h * 0.35, pond.h * 0.7);
		k.retargetIn = 1;
		steer(k, dt, pond, others, k.y > L * 0.5 ? 5 : 0.2);
		k.mode = "glide";
		bodyUpdate(k, dt, pond.rng);
		k.y = Math.min(k.y, pond.h - L * 0.25);
		if (jump.t > 0.45 && k.v < k.speed * 1.8) {
			k.jump = null;
			k.mode = "glide";
			k.modeLeft = lerp(1.2, 2, pond.rng());
			k.vTarget = k.speed;
			k.retargetIn = 0;
		}
	}
	if (prevY >= 0 && k.y < 0) emit({ kind: "exit", x: k.x, at: now, vx: Math.cos(k.heading) * k.v || jump.vx, vy: jump.vy, size: L, g: jump.g });
	if (prevY < 0 && k.y >= 0) emit({ kind: "entry", x: k.x, at: now, vx: jump.vx, vy: jump.vy, size: L, g: jump.g });
}
