/**
 * The `breakLoop` timeline: once the spin is going, every `breakInterval` seconds the other sword arrives and breaks the
 * one in the slot, forever. Enten (Chihiro's blade) rises out of the abyss in an ink vortex with three goldfish and
 * swings across Magatsumi; Magatsumi (the blade of calamity) returns in a red-and-black surge, thrusts down its own
 * axis and breaks Enten. Pure functions of the spin clock, like the intros, so the live icon and frame-exact exports
 * agree, and the clock already pauses off screen.
 *
 * One clash, `t` seconds after it starts (both directions share the beats):
 *
 *   0.00 ─ 0.40  OMEN        Enten: the vortex opens behind the koi, the goldfish start to circle.
 *                            Magatsumi: a crimson glow pulses round the disc, a jagged surge crackles down the blade line.
 *   0.30 ─ 0.78  ANTICIPATION  the sword in the slot trembles; the striker appears (Enten fades up out of the vortex and
 *                            swings in across the blade, Magatsumi thrusts in from far behind its own pommel, with a
 *                            silver streak); the goldfish spiral in toward the strike point.
 *   0.78         IMPACT      the struck sword snaps into pieces, a burst of sparks, a white flash down the blade,
 *                            an ink ripple and droplets, and a short jolt of the tile.
 *   0.78 ─ 1.50  SETTLE      the shards fly off, tumble and fade; the striker recoils a hair and settles into the exact
 *                            slot; the vortex / glow fades. At 1.50 every channel is back at rest with the new sword in place.
 *
 * The koi spin is never touched (the koi angle is the spin clock's alone); only the tile jolts.
 */
import { BURST_DURATION, DROPS_PER_SLOT, getBurst, NO_DROP, NO_RING, SLOT_COUNT, type BurstStyle } from "./enten-icon-click.ts";
import type { EntenArt } from "./enten-icon-art.ts";
import { progress, ring } from "./enten-icon-easing.ts";
import { FIRST_GLINT_AFTER, GLINT_DURATION, GLINT_INTERVAL, NO_GLINT, smoothstep, type Pose } from "./enten-icon-motion.ts";
import type { SwordKind } from "./art/blade-shape.ts";

/** Unit vector along the blade (pommel → tip) and across it (toward the black koi), as in `enten-icon-values.ts`. */
function getAlongBlade(rotation: number): [number, number] {
	const radians = (rotation * Math.PI) / 180;
	return [Math.cos(radians), Math.sin(radians)];
}

function getCutAxis(rotation: number): [number, number] {
	return getAlongBlade(rotation + 90);
}

/** Default seconds between clashes (`breakInterval`). */
export const DEFAULT_BREAK_INTERVAL = 7;
/** Length of one clash (s). */
export const CLASH_DURATION = 1.5;
/** Clashes never overlap: the interval is at least this long. */
const MIN_INTERVAL = CLASH_DURATION + 0.5;

const BEAT = {
	impact: 0.78,
	aura: { from: 0, to: 0.4 },
	auraFade: { from: 0.85, to: 1.4 },
	tremble: { from: 0.3, to: 0.78 },
	/** Enten: fades up out of the vortex and swings in. */
	entenIn: { from: 0.36, to: 0.5 },
	entenSwing: { from: 0.36, to: 0.78 },
	fish: { from: 0.06, to: 0.78 },
	fishIn: { from: 0.06, to: 0.2 },
	fishOut: { from: 0.7, to: 0.8 },
	trailFade: { from: 0.78, to: 1.05 },
	/** Magatsumi: the surge crackles down the blade line, then the sword thrusts in with a streak. */
	surge: { from: 0.08, to: 0.42 },
	surgeFade: { from: 0.5, to: 0.86 },
	magatsumiIn: { from: 0.42, to: 0.5 },
	magatsumiThrust: { from: 0.42, to: 0.78 },
	streak: { from: 0.5, to: 0.9 },
	/** Everything that rings is forced to rest over this window, so the hand-off to the steady state is exact. */
	settle: { from: 1.2, to: CLASH_DURATION },
} as const;

/** Enten swings in from this far across the blade (from the red koi's side, canvas units) and this many degrees open. */
const ENTEN_SWING = { distance: 270, degrees: 24, power: 2.2 } as const;
/** Magatsumi thrusts in from this far back along its own axis. */
const MAGATSUMI_THRUST = { distance: 720, power: 2.4 } as const;
/** After the hit the striker carries on a little and springs back (canvas units / degrees, decay s, period s). */
const RECOIL = { distance: 16, degrees: 2.2, decay: 0.12, period: 0.42 } as const;
const TREMBLE = { distance: 4, frequencyX: 23, frequencyY: 31 } as const;

/** Shards: velocity (canvas units/s) along the blade (toward the tip) and across it (toward the black koi), spin (°/s). */
type Flight = { along: number; across: number; spin: number };
/** Enten's swing knocks the pieces across the blade; Magatsumi's thrust drives them down along it. */
const FLIGHTS: Record<SwordKind, { full: ReadonlyArray<Flight>; glyph: ReadonlyArray<Flight> }> = {
	enten: {
		full: [
			{ along: -260, across: 330, spin: -150 },
			{ along: -60, across: 560, spin: 300 },
			{ along: 140, across: 470, spin: -360 },
			{ along: 300, across: 330, spin: 220 },
		],
		glyph: [
			{ along: -240, across: 300, spin: -130 },
			{ along: 160, across: 460, spin: 260 },
		],
	},
	magatsumi: {
		full: [
			{ along: -330, across: -320, spin: 150 },
			{ along: 120, across: -470, spin: -380 },
			{ along: 300, across: 430, spin: 420 },
			{ along: 480, across: -310, spin: -260 },
		],
		glyph: [
			{ along: -300, across: -300, spin: 130 },
			{ along: 360, across: -400, spin: -300 },
		],
	},
};
/** Flight drag (the pieces slow as `τ(1 − drag·τ)`), gravity (canvas units/s², down), and when they fade (s after the hit). */
const SHARD = { drag: 0.35, gravity: 640, fadeFrom: 0.16, fadeFor: 0.44, spinDrag: 0.3 } as const;

/** Sparks: they burst out from the strike point and are gone this soon. */
const SPARKS_FOR = 0.34;
/** The white flash down the blade at the hit. */
const FLASH = { at: BEAT.impact + 0.015, spread: 0.0035, from: BEAT.impact - 0.06, until: BEAT.impact + 0.25 } as const;
/** The tile jolt at the hit: a dip, a shake along the cut axis and a tiny twist. */
const JOLT = { dip: 0.028, dipDecay: 0.1, dipPeriod: 0.32, shake: 8, shakeDecay: 0.08, shakePeriod: 0.12, degrees: 0.6 } as const;
const IMPACT_BURST: BurstStyle = { dropStart: 0.75, dropReach: 1.15, dropSize: 1 };
const BURST_SEED = { enten: 5113, magatsumi: 6271 } as const;

/** The vortex opens from this scale and keeps turning (counter-clockwise, °/s); the calamity glow swells a little. */
const AURA = { startScale: 0.72, overshootScale: 1.04, turnSpeed: -210, glowFlicker: 0.18 } as const;

/** Three goldfish (Kuro, Aka, Nishiki): start angle (°), spiral radius from → to (canvas units), turns. */
export const GOLDFISH = [
	{ startDegrees: 200, from: 470, to: 40, turns: 0.85 },
	{ startDegrees: 320, from: 455, to: 55, turns: 0.8 },
	{ startDegrees: 80, from: 480, to: 30, turns: 0.9 },
] as const;
/** The trail is the last `share` of the path behind each fish. */
export const TRAIL_SHARE = 0.32;
const SURGE_FLICKER = { amount: 0.25, frequency: 17, rampIn: 0.08 } as const;

export type PieceOffset = { x: number; y: number; rotate: number; opacity: number };
export type FishPose = { x: number; y: number; heading: number; opacity: number };

/** One clash, or null between clashes (its layers are not even mounted then). */
export type ClashPose = {
	striker: SwordKind;
	broken: SwordKind;
	/** The striker on screen: offset (canvas units), rotation about its tsuba (°) and opacity. */
	strikerX: number;
	strikerY: number;
	strikerRotate: number;
	strikerOpacity: number;
	/** The broken sword's pieces (hilt first): offset, spin about the piece (°) and opacity. */
	pieces: Array<PieceOffset>;
	/** 0–1 burst of sparks at the strike point, or -1 for none. */
	sparks: number;
	/** The back layer (Enten: the abyss vortex; Magatsumi: the calamity glow): opacity, scale, turn (°). */
	auraOpacity: number;
	auraScale: number;
	auraTurn: number;
	/** Enten only (full drawing): the goldfish, and how far along their spirals they (and their trails) are. */
	fish: Array<FishPose>;
	trail: number;
	trailOpacity: number;
	/** Magatsumi only: 0–1 draw-on of the jagged surge along the blade line, and its opacity. */
	surge: number;
	surgeOpacity: number;
};

export type BreakLoopOptions = {
	breakLoop: boolean;
	/** Seconds between clashes. */
	breakInterval: number;
};

/** Seconds between clashes, never shorter than a clash plus a breath. */
function getInterval(options: BreakLoopOptions): number {
	return Math.max(MIN_INTERVAL, options.breakInterval);
}

/** Odd clashes: Enten breaks Magatsumi; even ones: Magatsumi takes the slot back. Before the first, Magatsumi holds it. */
function getStriker(index: number): SwordKind {
	return index % 2 === 1 ? "enten" : "magatsumi";
}

/** Where the loop is `spinTime` seconds into the spin: the sword in the slot, and the running clash (if any). */
function getPhase(spinTime: number, options: BreakLoopOptions): { sword: SwordKind; clash: { index: number; t: number } | null; sinceClash: number } {
	const interval = getInterval(options);
	const index = Math.floor(spinTime / interval);
	if (!options.breakLoop || index < 1) return { sword: "magatsumi", clash: null, sinceClash: -1 };
	const t = spinTime - index * interval;
	// During a clash the slot still holds the sword being broken.
	if (t < CLASH_DURATION) return { sword: getStriker(index - 1), clash: { index, t }, sinceClash: t };
	return { sword: getStriker(index), clash: null, sinceClash: t };
}

/** True while a clash runs: clicks then only squash the icon. */
export function isClashing(spinTime: number, options: BreakLoopOptions): boolean {
	return options.breakLoop && getPhase(spinTime, options).clash !== null;
}

/** Lays the break loop over a steady-state pose (`spinTime` seconds into the spin). */
export function addBreakLoop(pose: Pose, spinTime: number, art: EntenArt, options: BreakLoopOptions): void {
	if (!options.breakLoop) return;
	const { sword, clash, sinceClash } = getPhase(spinTime, options);
	pose.sword = sword;
	// The idle glint skips any slot that would overlap a clash (so it never pops in or out half-way).
	const glintSlot = spinTime - ((spinTime - FIRST_GLINT_AFTER) % GLINT_INTERVAL);
	if (isClashing(glintSlot, options) || isClashing(glintSlot + GLINT_DURATION, options)) pose.glint = NO_GLINT;
	// The hit's ripple may outlive the clash itself.
	if (sinceClash >= 0) pose.effects = getImpactEffects(sinceClash - BEAT.impact, art, getStriker(Math.floor(spinTime / getInterval(options))));
	if (!clash) return;

	const striker = getStriker(clash.index);
	const broken = sword;
	const { t } = clash;
	const sinceImpact = t - BEAT.impact;
	const rest = 1 - smoothstep(progress(t, BEAT.settle));

	const isFlashing = t > FLASH.from && t < FLASH.until;
	if (isFlashing) pose.flash = Math.max(pose.flash, Math.exp(-((t - FLASH.at) ** 2) / FLASH.spread));
	pose.tileScale *= 1 - JOLT.dip * ring(sinceImpact, JOLT.dipDecay, JOLT.dipPeriod) * rest;
	pose.tileShake += JOLT.shake * ring(sinceImpact, JOLT.shakeDecay, JOLT.shakePeriod) * rest;
	pose.tileRotate += JOLT.degrees * ring(sinceImpact, JOLT.shakeDecay, JOLT.shakePeriod * 1.3) * rest;
	if (striker === "magatsumi") {
		const streak = progress(t, BEAT.streak);
		pose.streak = t >= BEAT.streak.from && t <= BEAT.streak.to ? streak : -1;
	}

	pose.clash = {
		striker,
		broken,
		...getStrikerPath(t, art, striker, rest),
		pieces: getPieces(t, art, striker),
		sparks: sinceImpact >= 0 && sinceImpact < SPARKS_FOR ? sinceImpact / SPARKS_FOR : -1,
		...getAura(t, striker),
		...getGoldfish(t, art, striker),
		...getSurge(t, striker),
	};
}

/** The striker's path into the slot, plus its recoil after the hit. */
function getStrikerPath(
	t: number,
	art: EntenArt,
	striker: SwordKind,
	rest: number,
): Pick<ClashPose, "strikerX" | "strikerY" | "strikerRotate" | "strikerOpacity"> {
	const [alongX, alongY] = getAlongBlade(art.katanaRotation);
	const [axisX, axisY] = getCutAxis(art.katanaRotation);
	const recoil = ring(t - BEAT.impact, RECOIL.decay, RECOIL.period) * rest;

	if (striker === "enten") {
		// Out of the vortex on the red koi's side, swinging up across the blade: accelerating, so it lands hard.
		const away = 1 - progress(t, BEAT.entenSwing) ** ENTEN_SWING.power;
		const across = -ENTEN_SWING.distance * away + RECOIL.distance * recoil;
		return {
			strikerX: axisX * across,
			strikerY: axisY * across,
			strikerRotate: ENTEN_SWING.degrees * away - RECOIL.degrees * recoil,
			strikerOpacity: smoothstep(progress(t, BEAT.entenIn)),
		};
	}
	// Down its own axis from far behind the pommel.
	const back = MAGATSUMI_THRUST.distance * (1 - progress(t, BEAT.magatsumiThrust) ** MAGATSUMI_THRUST.power) - RECOIL.distance * recoil;
	return { strikerX: -alongX * back, strikerY: -alongY * back, strikerRotate: 0, strikerOpacity: smoothstep(progress(t, BEAT.magatsumiIn)) };
}

/** The struck sword trembles under the omen, then its pieces fly: drag, gravity, tumble, fade. */
function getPieces(t: number, art: EntenArt, striker: SwordKind): Array<PieceOffset> {
	const flights = art.isGlyph ? FLIGHTS[striker].glyph : FLIGHTS[striker].full;
	const tau = t - BEAT.impact;
	if (tau < 0) {
		const amount = TREMBLE.distance * progress(t, BEAT.tremble);
		const x = amount * Math.sin(2 * Math.PI * TREMBLE.frequencyX * t);
		const y = amount * Math.cos(2 * Math.PI * TREMBLE.frequencyY * t);
		return art.shards.map(() => ({ x, y, rotate: 0, opacity: 1 }));
	}
	const [alongX, alongY] = getAlongBlade(art.katanaRotation);
	const [axisX, axisY] = getCutAxis(art.katanaRotation);
	const travel = tau * (1 - SHARD.drag * tau);
	const opacity = 1 - smoothstep((tau - SHARD.fadeFrom) / SHARD.fadeFor);
	return art.shards.map((_, index) => {
		const flight = flights[index] ?? { along: 0, across: 0, spin: 0 };
		return {
			x: (alongX * flight.along + axisX * flight.across) * travel,
			y: (alongY * flight.along + axisY * flight.across) * travel + 0.5 * SHARD.gravity * tau ** 2,
			rotate: flight.spin * tau * (1 - SHARD.spinDrag * tau),
			opacity,
		};
	});
}

/** The ripple and droplets of the hit (droplets only on the full drawing, as in the intros). */
function getImpactEffects(sinceImpact: number, art: EntenArt, striker: SwordKind): Pose["effects"] {
	if (sinceImpact < 0 || sinceImpact > BURST_DURATION) return null;
	const burst = getBurst(sinceImpact, BURST_SEED[striker], art.discRadius, IMPACT_BURST);
	const rings = Array.from({ length: SLOT_COUNT }, () => NO_RING);
	const drops = Array.from({ length: SLOT_COUNT * DROPS_PER_SLOT }, () => NO_DROP);
	rings[0] = burst.ring;
	if (!art.isGlyph) {
		burst.drops.forEach((drop, index) => {
			drops[index] = drop;
		});
	}
	return { rings, drops };
}

function getAura(t: number, striker: SwordKind): Pick<ClashPose, "auraOpacity" | "auraScale" | "auraTurn"> {
	const opening = smoothstep(progress(t, BEAT.aura));
	const fade = 1 - smoothstep(progress(t, BEAT.auraFade));
	if (striker === "enten") {
		return { auraOpacity: opening * fade, auraScale: AURA.startScale + (AURA.overshootScale - AURA.startScale) * opening, auraTurn: AURA.turnSpeed * t };
	}
	// The calamity glow flickers like a struck lamp before it steadies.
	const flicker = 1 - AURA.glowFlicker * Math.abs(Math.sin(2 * Math.PI * 9 * t)) * (1 - progress(t, { from: 0.3, to: BEAT.impact }));
	return { auraOpacity: opening * fade * flicker, auraScale: 0.9 + 0.16 * smoothstep(progress(t, { from: 0, to: BEAT.impact })), auraTurn: 0 };
}

/** A point on goldfish `index`'s spiral, `s` (0–1) of the way along it, relative to the disc centre. */
export function getGoldfishPoint(index: number, s: number): [number, number] {
	const fish = GOLDFISH[index] ?? GOLDFISH[0];
	const angle = ((fish.startDegrees + 360 * fish.turns * s) * Math.PI) / 180;
	const radius = fish.from + (fish.to - fish.from) * s ** 1.4;
	return [radius * Math.cos(angle), radius * Math.sin(angle)];
}

function getGoldfish(t: number, art: EntenArt, striker: SwordKind): Pick<ClashPose, "fish" | "trail" | "trailOpacity"> {
	if (striker !== "enten" || art.isGlyph) return { fish: [], trail: 0, trailOpacity: 0 };
	// They speed up as they spiral in, so they reach the strike point with the blade.
	const s = progress(t, BEAT.fish) ** 1.25;
	const opacity = smoothstep(progress(t, BEAT.fishIn)) * (1 - smoothstep(progress(t, BEAT.fishOut)));
	const fish = GOLDFISH.map((_, index): FishPose => {
		const [x, y] = getGoldfishPoint(index, s);
		const [aheadX, aheadY] = getGoldfishPoint(index, Math.min(1, s + 0.01));
		const [behindX, behindY] = getGoldfishPoint(index, Math.max(0, s - 0.01));
		return { x: art.center[0] + x, y: art.center[1] + y, heading: (Math.atan2(aheadY - behindY, aheadX - behindX) * 180) / Math.PI, opacity };
	});
	const trailOpacity = smoothstep(progress(t, BEAT.fishIn)) * (1 - smoothstep(progress(t, BEAT.trailFade)));
	return { fish, trail: s, trailOpacity };
}

function getSurge(t: number, striker: SwordKind): Pick<ClashPose, "surge" | "surgeOpacity"> {
	if (striker !== "magatsumi") return { surge: -1, surgeOpacity: 0 };
	const flicker = 1 - SURGE_FLICKER.amount * Math.abs(Math.sin(2 * Math.PI * SURGE_FLICKER.frequency * t));
	return {
		surge: smoothstep(progress(t, BEAT.surge)),
		surgeOpacity: smoothstep(t / SURGE_FLICKER.rampIn) * flicker * (1 - smoothstep(progress(t, BEAT.surgeFade))),
	};
}
