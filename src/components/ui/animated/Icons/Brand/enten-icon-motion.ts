/**
 * Pose type, shared constants and the "simple" intro + steady spin for EntenIcon.
 * Pure functions (seconds in, pose out) so the live component and frame-exact exports run the same code.
 * The "scenic" and "scenicUkiyoE" intros live in `enten-icon-entrance-scenic.ts` / `enten-icon-entrance-ukiyoe.ts`;
 * `enten-icon-entrance.ts` picks between them.
 */
import type { Drop, Ring } from "./enten-icon-click.ts";
import type { PrintPose } from "./enten-icon-entrance-ukiyoe.ts";
import type { ClashPose } from "./enten-icon-break-loop.ts";
import type { SwordKind } from "./art/blade-shape.ts";

/** Everything is drawn on a 1024×1024 canvas; the SVG scales it to the requested size. */
export const VIEW_SIZE = 1024;
export const VIEW_CENTER = VIEW_SIZE / 2;

/** Corner radius of the washi tile (app-icon squircle-ish). */
export const TILE_RADIUS = 228;

/** Intro: paint-on of the koi circle, then the katana is drawn pommel → tip with a slash flash and a glint. */
export const INTRO_DURATION = 2;
export const WIPE_DURATION = 0.85;
/** Slight overshoot so the ragged brush edge never leaves a gap at the end of the circle. */
export const WIPE_OVERSHOOT = 1.04;
export const DRAW_START = 0.8;
export const DRAW_DURATION = 0.18;

/** Slash flash: a gaussian bump around `peak`, only evaluated inside the [from, until] window. */
export const SLASH_FLASH = { peak: 0.98, spread: 0.012, from: 0.8, until: 1.35 } as const;
export const INTRO_GLINT_START = 1.25;

/** Steady state: the spin eases in over this long so there is no jolt when the intro hands off. */
export const SPIN_EASE_IN = 1.5;
export const DEFAULT_TURN_SECONDS = 10;
export const FULL_TURN = 360;

/** Fins trail the body: a gentle sway whose period divides the default 10 s turn. */
export const FIN_SWAY = { degrees: 1.4, period: 2.5 } as const;

/** Blade glint: first one shortly after the spin starts, then one every 5 s (twice per default turn). */
export const GLINT_DURATION = 0.55;
export const GLINT_INTERVAL = 5;
export const FIRST_GLINT_AFTER = 2;

/** `glint` value meaning "no glint this frame". */
export const NO_GLINT = -1;

export type Pose = {
	/** 0–1: clockwise paint-on of the koi circle. */
	wipe: number;
	/** 0–1: katana drawn pommel → tip. */
	draw: number;
	/** Slash flash opacity. */
	flash: number;
	/** 0–1 position of the glint along the blade, or `NO_GLINT`. */
	glint: number;
	/** Koi rotation in degrees, clockwise. */
	angle: number;
	/** Extra fin rotation in degrees (on top of `angle`). */
	fin: number;

	// The channels below are only moved by the scenic intros. In every other pose they sit at their neutral value
	// (see `NEUTRAL_SCENIC`), so the simple intro and the steady state draw exactly as they did before they existed.

	/** Whole-tile scale kick on top of the press squash (1 = none). */
	tileScale: number;
	/** Whole-tile shake along the cut (canvas units, + = toward the black half) and rotation in degrees. */
	tileShake: number;
	tileRotate: number;
	/** Scale of the red half of the disc: the ink bloom (1 = full size). */
	bloom: number;
	/** The black koi swirling in: extra rotation in degrees, scale and opacity (0° / 1 / 1 = locked in place). */
	blackAngle: number;
	blackScale: number;
	blackOpacity: number;
	/** The cut: the two halves are pushed apart by this many canvas units, across the blade, and heal back to 0. */
	split: number;
	finOpacity: number;
	/** Eyes and gills of the red koi. */
	detailOpacity: number;
	/** The falling ink drop: its height (canvas y), stretch (1 = round) and opacity. */
	dropY: number;
	/** Vertical elongation of the drop (1 = round). */
	dropStretch: number;
	dropOpacity: number;
	/** The katana slides in along its own axis from this far back (canvas units, 0 = in place). */
	slide: number;
	/** 0–1 travel of the slash streak across the tile, or -1 for none. */
	streak: number;
	/** Ripples and droplets started by the intro itself (merged with click effects), or null. */
	effects: IntroEffects | null;
	/** The red half's opacity and an extra offset of it on screen (canvas units): the sun block printed off-register. */
	redOpacity: number;
	redShiftX: number;
	redShiftY: number;
	/** Extra on-screen offset of the black half (canvas units): its leap out of the wave. */
	blackShiftX: number;
	blackShiftY: number;
	/** The woodblock-print layers of the ukiyo-e intro, or null (they are not even mounted then). */
	print: PrintPose | null;

	// The break loop (`breakLoop`). Neutral (Magatsumi, no clash) everywhere else.

	/** The sword in the slot. */
	sword: SwordKind;
	/** A clash in progress (the other sword arriving and breaking this one), or null (its layers are not mounted then). */
	clash: ClashPose | null;
};

/** Ripple rings and droplets the intro drives, in the same shapes the click effects use. */
export type IntroEffects = { rings: Array<Ring>; drops: Array<Drop> };

export type TimelineOptions = {
	/** Play the paint-on intro. */
	intro: boolean;
	/** Keep spinning after the intro. */
	spin: boolean;
	/** Seconds per full koi turn. */
	turnSeconds: number;
};

/** Neutral values of the scenic-only channels. */
export const NEUTRAL_SCENIC = {
	tileScale: 1,
	tileShake: 0,
	tileRotate: 0,
	bloom: 1,
	blackAngle: 0,
	blackScale: 1,
	blackOpacity: 1,
	split: 0,
	finOpacity: 1,
	detailOpacity: 1,
	dropY: 0,
	dropStretch: 1,
	dropOpacity: 0,
	slide: 0,
	streak: -1,
	effects: null,
	redOpacity: 1,
	redShiftX: 0,
	redShiftY: 0,
	blackShiftX: 0,
	blackShiftY: 0,
	print: null,
	sword: "magatsumi",
	clash: null,
} as const satisfies Partial<Pose>;

/** Fully painted, not spinning: the static icon (reduced motion / `noAnimation`). */
export const SETTLED_POSE: Pose = { wipe: 1, draw: 1, flash: 0, glint: NO_GLINT, angle: 0, fin: 0, ...NEUTRAL_SCENIC };

/** Blank washi tile: where the simple intro starts, so it has something to paint on. */
export const BLANK_POSE: Pose = { ...SETTLED_POSE, wipe: 0, draw: 0 };

export function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

export function smoothstep(value: number): number {
	const x = clamp01(value);
	return x * x * (3 - 2 * x);
}

/** Seconds since the spin began for a timeline whose intro lasts `introDuration`. */
export function getSpinTime(elapsed: number, introDuration: number): number {
	return Math.max(0, elapsed - introDuration);
}

/**
 * The part of the steady state that does not depend on how the spin got going: the fins' sway and the blade's glint every
 * 5 s. Both start from nothing (sway ramps in, the first glint waits), so any intro can hand off to them seamlessly.
 */
export function addSteadyDetails(pose: Pose, spinTime: number): void {
	const swayRamp = clamp01(spinTime / SPIN_EASE_IN);
	pose.fin += swayRamp * FIN_SWAY.degrees * Math.sin((2 * Math.PI * spinTime) / FIN_SWAY.period);

	const sinceGlintSlot = (spinTime - FIRST_GLINT_AFTER) % GLINT_INTERVAL;
	if (spinTime >= FIRST_GLINT_AFTER && sinceGlintSlot < GLINT_DURATION) pose.glint = smoothstep(sinceGlintSlot / GLINT_DURATION);
}

/** The simple intro: the circle paints on, then the katana is drawn on with a slash flash. */
export function getSimplePoseAt(elapsed: number, { intro, spin, turnSeconds }: TimelineOptions): Pose {
	const introDuration = intro ? INTRO_DURATION : 0;
	const pose: Pose = { ...SETTLED_POSE };

	if (intro && elapsed < INTRO_DURATION) {
		pose.wipe = clamp01(smoothstep(elapsed / WIPE_DURATION) * WIPE_OVERSHOOT);
		pose.draw = smoothstep((elapsed - DRAW_START) / DRAW_DURATION);

		const isFlashing = elapsed > SLASH_FLASH.from && elapsed < SLASH_FLASH.until;
		pose.flash = isFlashing ? Math.exp(-((elapsed - SLASH_FLASH.peak) ** 2) / SLASH_FLASH.spread) : 0;

		const introGlintEnd = INTRO_GLINT_START + GLINT_DURATION;
		if (elapsed >= INTRO_GLINT_START && elapsed < introGlintEnd) pose.glint = smoothstep((elapsed - INTRO_GLINT_START) / GLINT_DURATION);
	}

	if (!spin) return pose;

	// Seconds since the spin began. Speed ramps up linearly, so the angle is quadratic then linear (continuous, no jolt).
	const spinTime = getSpinTime(elapsed, introDuration);
	const speed = FULL_TURN / turnSeconds;
	const easedAngle = (speed * spinTime ** 2) / (2 * SPIN_EASE_IN);
	const steadyAngle = speed * (spinTime - SPIN_EASE_IN / 2);
	pose.angle = (spinTime < SPIN_EASE_IN ? easedAngle : steadyAngle) % FULL_TURN;

	addSteadyDetails(pose, spinTime);
	return pose;
}
