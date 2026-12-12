import { smoothstep } from "./enten-icon-motion.ts";
import { createRandom } from "./art/noise.ts";

/**
 * Click physics + click-effect timing for EntenIcon. Pure TypeScript, no DOM.
 *
 * Three click styles (`clickAnimation`), all sharing the press squash and the spin spring:
 *
 * - `sm`: the v6.9 click, exactly (checked number for number against the v6.9 module): the koi take one extra turn, a
 *         glint and a flash run down the blade, one ink ring and six droplets spread. About 1 s.
 * - `md`: the v7.0 click (the default), the iai draw below. About 0.6 s.
 * - `lg`: an ink-and-print version of `md`: a bigger wind-up and whip, a heavy wet brush slash that bleeds into the paper,
 *         a soft ink halo and a bold enso ring, ink splatter, a big 斬 hanko stamped in, and (ukiyo-e look) the great wave
 *         surges and throws spray. Under 1 s.
 *
 * One `md` click is an iai draw (about 0.6 s, the ripple's tail a little longer):
 *
 *   0.00 ─ 0.09  ANTICIPATION  the press squash pops back; the koi pull back a few degrees, as if winding up
 *   0.09         DRAW          the koi whip forward into one extra turn (a damped spring with a hard kick)
 *   0.04 ─ 0.38  SLASH         a brush-stroke arc sweeps along the blade line and across the tile, head first, then its
 *                              dry tail follows it off (sumi in the ink look, a carved keyline in the ukiyo-e look)
 *   0.06 ─ 0.50  CUT           the yin-yang halves part along the cut and snap back together; the tile jolts once
 *   0.06 ─ 0.50  GLINT         the blade flashes and a glint runs down it to the point
 *   0.08 ─ 0.80  RING          one ink ring (wave foam in the ukiyo-e look) and a few vermilion droplets spread out
 *   0.12 ─ 0.55  斬             a small 斬 (zan, "cut") seal flashes by the point and fades (full drawing only)
 *
 * Rapid clicks stack: a click while the koi are still whipping skips the wind-up and adds its turn at once (at most two
 * pending), every effect has `SLOT_COUNT` slots so overlapping clicks never cut one another off, and the slash arcs
 * alternate sides and tilt a little so they never draw on top of each other.
 *
 * - press:  the icon squashes to `PRESS_SCALE` while held, then pops back with a small overshoot.
 * - spin:   the extra angle follows a damped spring toward the next multiple of 360°, so it only ever adds to the steady
 *           spin, the angle stays continuous and once it settles the extra is a whole number of turns.
 * - pulse:  reduced-motion users get only a short opacity dip.
 */

export const PRESS_SCALE = 0.94;
export const SLOT_COUNT = 3;
export const DROPS_PER_SLOT = 6;

/** Ripples and droplets of the intros and the break loop (`getBurst`); a click's own ripple is shorter. */
const RING_DURATION = 1.05;
/** Click glint is a touch bigger than the idle one (every style). */
export const CLICK_GLINT_SCALE = 1.7;
const PRESS_SPRING = { omega: 34, zeta: 0.5, popVelocity: 1.1 } as const;

export type ClickStyle = "sm" | "md" | "lg";
/** The style `clickAnimation={true}` (and the default) plays. */
export const DEFAULT_CLICK_STYLE: ClickStyle = "md";

/** What `clickAnimation` accepts: a style, `true` (the default style) or `false` (no reaction at all). */
export type ClickAnimation = boolean | ClickStyle;

export function resolveClickStyle(animation: ClickAnimation): ClickStyle | null {
	if (animation === false) return null;
	return animation === true ? DEFAULT_CLICK_STYLE : animation;
}

type SlashSpec = { from: number; headSeconds: number; tailDelay: number; tailSeconds: number; tiltDegrees: number; weight: number; wet: number };
type CutSpec = { distance: number; peak: number; from: number; settleFrom: number; jolt: number; joltPeriod: number; joltDecay: number; duration: number };
type ZanSpec = { from: number; inSeconds: number; holdUntil: number; outUntil: number; startScale: number; size: number };
type BleedSpec = { from: number; inSeconds: number; outUntil: number; peak: number; startRadius: number; growth: number };
type SurgeSpec = { from: number; peakAt: number; until: number; lift: number; splashFrom: number; splashUntil: number };

type StyleSpec = {
	spin: { omega: number; zeta: number; kickVelocity: number; maxVelocity: number; maxPendingDegrees: number };
	/** v7 spin: a wind-up, the velocity clamped every sub-step, kicks added to the forward speed only. `sm` keeps the v6.9 spring. */
	isGuarded: boolean;
	/** The wind-up before the whip: degrees pulled back over `seconds`; the whip is `whipInFlight` degrees away or less to count as idle. */
	windUp: { degrees: number; seconds: number; whipInFlight: number } | null;
	flash: { peak: number; width: number };
	glint: { delay: number; duration: number };
	ring: { duration: number; delay: number; startRadius: number; travelShare: number; widthScale: number };
	drops: BurstStyle;
	slash: SlashSpec | null;
	cut: CutSpec | null;
	zan: ZanSpec | null;
	bleed: BleedSpec | null;
	surge: SurgeSpec | null;
	/** How long one click's effects last (s). */
	duration: number;
};

/** Droplets of a v6.9 click leave from the rim; `md` throws them off the cut a little closer and smaller; `lg` splatters ink. */
const DROPS_SM: BurstStyle = { dropStart: 0.8, dropReach: 1, dropSize: 1 };
const DROPS_MD: BurstStyle = { dropStart: 0.86, dropReach: 0.7, dropSize: 0.8 };
const DROPS_LG: BurstStyle = { dropStart: 0.84, dropReach: 1.05, dropSize: 1.35 };

const SM_RING = { duration: 1.05, delay: 0, startRadius: 60, travelShare: 1, widthScale: 1 } as const;
const MD_RING = { duration: 0.8, delay: 0.1, startRadius: 250, travelShare: 0.62, widthScale: 1 } as const;
const LG_RING = { duration: 0.82, delay: 0.12, startRadius: 245, travelShare: 0.72, widthScale: 1.7 } as const;

const MD_SLASH: SlashSpec = { from: 0.04, headSeconds: 0.2, tailDelay: 0.07, tailSeconds: 0.27, tiltDegrees: 7, weight: 1, wet: 0 };
const LG_SLASH: SlashSpec = { from: 0.05, headSeconds: 0.22, tailDelay: 0.1, tailSeconds: 0.5, tiltDegrees: 9, weight: 2, wet: 1 };
const MD_CUT: CutSpec = { distance: 15, peak: 0.1, from: 0.05, settleFrom: 0.2, jolt: 7, joltPeriod: 0.14, joltDecay: 0.08, duration: 0.4 };
const LG_CUT: CutSpec = { distance: 19, peak: 0.12, from: 0.06, settleFrom: 0.22, jolt: 9, joltPeriod: 0.15, joltDecay: 0.09, duration: 0.45 };
const MD_ZAN: ZanSpec = { from: 0.12, inSeconds: 0.08, holdUntil: 0.3, outUntil: 0.55, startScale: 1.3, size: 1 };
const LG_ZAN: ZanSpec = { from: 0.1, inSeconds: 0.07, holdUntil: 0.5, outUntil: 0.92, startScale: 1.75, size: 1.4 };

const STYLES: Record<ClickStyle, StyleSpec> = {
	sm: {
		spin: { omega: 8.2, zeta: 0.8, kickVelocity: 380, maxVelocity: 1800, maxPendingDegrees: 720 },
		isGuarded: false,
		windUp: null,
		flash: { peak: 0.07, width: 0.1 },
		glint: { delay: 0, duration: 0.42 },
		ring: SM_RING,
		drops: DROPS_SM,
		slash: null,
		cut: null,
		zan: null,
		bleed: null,
		surge: null,
		duration: SM_RING.duration,
	},
	md: {
		spin: { omega: 9.5, zeta: 0.74, kickVelocity: 980, maxVelocity: 2400, maxPendingDegrees: 720 },
		isGuarded: true,
		windUp: { degrees: 9, seconds: 0.09, whipInFlight: 40 },
		flash: { peak: 0.13, width: 0.07 },
		glint: { delay: 0.06, duration: 0.4 },
		ring: MD_RING,
		drops: DROPS_MD,
		slash: MD_SLASH,
		cut: MD_CUT,
		zan: MD_ZAN,
		bleed: null,
		surge: null,
		duration: Math.max(MD_RING.delay + MD_RING.duration, MD_SLASH.from + MD_SLASH.tailDelay + MD_SLASH.tailSeconds, MD_CUT.duration, MD_ZAN.outUntil),
	},
	lg: {
		spin: { omega: 9.2, zeta: 0.72, kickVelocity: 1250, maxVelocity: 2400, maxPendingDegrees: 720 },
		isGuarded: true,
		windUp: { degrees: 13, seconds: 0.11, whipInFlight: 40 },
		flash: { peak: 0.15, width: 0.08 },
		glint: { delay: 0.07, duration: 0.45 },
		ring: LG_RING,
		drops: DROPS_LG,
		slash: LG_SLASH,
		cut: LG_CUT,
		zan: LG_ZAN,
		bleed: { from: 0.1, inSeconds: 0.12, outUntil: 0.95, peak: 0.55, startRadius: 255, growth: 190 },
		surge: { from: 0.08, peakAt: 0.3, until: 0.85, lift: 80, splashFrom: 0.14, splashUntil: 0.9 },
		duration: 0.95,
	},
};

const FLASH_DURATION = 0.5;
const DROP_DURATION = 0.9;
const PULSE_DURATION = 0.4;
const FULL_TURN = 360;

/** Fixed physics step (s). Long frames are split into several of these so the springs stay stable. */
const PHYSICS_STEP = 1 / 240;

/** Rest thresholds: below these the springs snap to their target and `isActive` can go false. */
const PRESS_REST = { offset: 2e-4, velocity: 2e-3 } as const;
const SPIN_REST = { offset: 0.02, velocity: 0.2 } as const;

/** Ink ripple: radius grows fast then eases out; stroke thins; opacity fades in over `fadeInSeconds` then out. */
const RING = {
	startRadius: 60,
	travel: 660,
	radiusCurve: 2.6,
	startWidth: 6,
	widthRange: 36,
	widthCurve: 0.9,
	fadeInSeconds: 0.05,
	fadeOutCurve: 1.3,
	driftDegPerSecond: 40,
} as const;

/** Droplets leave from `edgeFraction` of the disc radius, drift out with exponential drag, shrink and fade. */
const DROP = {
	edgeFraction: 0.8,
	reach: { min: 130, spread: 90 },
	size: { min: 11, spread: 11 },
	delay: { min: 0.04, spread: 0.06 },
	angleJitter: 0.7,
	dragSeconds: 0.22,
	growSeconds: 0.06,
	fadeStart: 0.55,
	shrinkCurve: 0.7,
} as const;

export type Ring = { radius: number; width: number; opacity: number; rotation: number };
export type Drop = { x: number; y: number; radius: number; opacity: number };
/** One slash arc: the drawn stretch of it (shares of its length), which side of the blade it bows to, and its tilt. */
export type Slash = { head: number; tail: number; opacity: number; side: 1 | -1; tilt: number; weight: number; wet: number };
export type Zan = { opacity: number; scale: number };
export type Bleed = { radius: number; opacity: number };

export type ClickView = {
	/** Press squash scale (1 = at rest). */
	scale: number;
	/** Extra koi rotation in degrees (adds to the steady spin). */
	spin: number;
	flash: number;
	/** 0–1 along the blade, or -1 for none. */
	glint: number;
	rings: Array<Ring>;
	drops: Array<Drop>;
	/** One per slot. */
	slashes: Array<Slash>;
	/** The halves parted across the blade (canvas units), and the tile's jolt along the cut (canvas units). */
	split: number;
	shake: number;
	zan: Zan;
	/** `lg`: the soft ink halo around the ring (a wash that bleeds outward). */
	bleed: Bleed;
	/** `lg`, ukiyo-e look: how far the great wave heaves up (canvas units) and how far its spray puff has come (0–1, -1 for none). */
	surge: number;
	splash: number;
	/** 0–1 reduced-motion opacity dip. */
	pulse: number;
};

export const NO_RING: Ring = { radius: 0, width: 0, opacity: 0, rotation: 0 };
export const NO_DROP: Drop = { x: 0, y: 0, radius: 0, opacity: 0 };
export const NO_SLASH: Slash = { head: 0, tail: 0, opacity: 0, side: 1, tilt: 0, weight: 1, wet: 0 };
export const NO_ZAN: Zan = { opacity: 0, scale: 1 };
export const NO_BLEED: Bleed = { radius: 0, opacity: 0 };
export const NO_CLICK: ClickView = {
	scale: 1,
	spin: 0,
	flash: 0,
	glint: -1,
	rings: [],
	drops: [],
	slashes: [],
	split: 0,
	shake: 0,
	zan: NO_ZAN,
	bleed: NO_BLEED,
	surge: 0,
	splash: -1,
	pulse: 0,
};

type Slot = { startedAt: number; seed: number; style: ClickStyle };

/** One semi-implicit Euler step of x'' = -2ζω·x' - ω²·(x - target). */
function stepSpring(position: number, velocity: number, target: number, omega: number, zeta: number, dt: number): [number, number] {
	const nextVelocity = velocity + (-2 * zeta * omega * velocity - omega * omega * (position - target)) * dt;
	return [position + nextVelocity * dt, nextVelocity];
}

export class ClickSim {
	/** Simulation clock in seconds. */
	time = 0;

	private pressed = false;
	private scale = 1;
	private scaleVelocity = 0;
	private extraSpin = 0;
	private spinVelocity = 0;
	private spinTarget = 0;
	private slots: Array<Slot | null> = Array(SLOT_COUNT).fill(null);
	private nextSlot = 0;
	private clickCount = 0;
	private flashStartedAt = -Infinity;
	private pulseStartedAt = -Infinity;
	/** When the wound-up whip lets go (the extra turn is added then), or `Infinity` when none is waiting. */
	private whipAt = Infinity;
	private windUpStartedAt = -Infinity;
	/** The style of the latest click (its flash, glint and wind-up are the ones still playing). */
	private playing: ClickStyle = DEFAULT_CLICK_STYLE;
	/** The style the next click plays. Safe to change at any time: clicks already in flight keep theirs. */
	style: ClickStyle = DEFAULT_CLICK_STYLE;

	press(): void {
		this.pressed = true;
	}

	release(): void {
		this.pressed = false;
	}

	/** Full click: wind-up and whip, slash, cut, glint, ring and drops (what depends on the style: see `STYLES`). */
	click(): void {
		const spec = STYLES[this.style];
		this.playing = this.style;
		this.pressed = false;
		this.scaleVelocity += PRESS_SPRING.popVelocity;
		// Only a click from rest winds up first; while the koi are still whipping (or winding up) the turn goes on at once.
		const windUp = spec.windUp;
		const isWhipping = this.whipAt !== Infinity || (windUp !== null && Math.abs(this.spinTarget - this.extraSpin) > windUp.whipInFlight);
		if (isWhipping || !windUp) this.whip();
		else {
			this.windUpStartedAt = this.time;
			this.whipAt = this.time + windUp.seconds;
		}
		this.slots[this.nextSlot] = { startedAt: this.time, seed: 1013 + 7919 * ++this.clickCount, style: this.style };
		this.nextSlot = (this.nextSlot + 1) % SLOT_COUNT;
		this.flashStartedAt = this.time;
	}

	private whip(): void {
		const { spin, isGuarded } = STYLES[this.playing];
		this.whipAt = Infinity;
		if (this.spinTarget - this.extraSpin < spin.maxPendingDegrees) this.spinTarget += FULL_TURN;
		this.spinVelocity = Math.min(spin.maxVelocity, (isGuarded ? Math.max(0, this.spinVelocity) : this.spinVelocity) + spin.kickVelocity);
	}

	/** Reduced motion: just an opacity dip. */
	pulse(): void {
		this.pulseStartedAt = this.time;
	}

	step(dt: number): void {
		const substeps = Math.max(1, Math.ceil(dt / PHYSICS_STEP));
		const h = dt / substeps;

		for (let i = 0; i < substeps; i++) {
			if (this.time >= this.whipAt) this.whip();
			const scaleTarget = this.pressed ? PRESS_SCALE : 1;
			[this.scale, this.scaleVelocity] = stepSpring(this.scale, this.scaleVelocity, scaleTarget, PRESS_SPRING.omega, PRESS_SPRING.zeta, h);
			const { spin: spring, isGuarded } = STYLES[this.playing];
			const [spin, velocity] = stepSpring(this.extraSpin, this.spinVelocity, this.spinTarget, spring.omega, spring.zeta, h);
			if (isGuarded) {
				// Stacked clicks pull the spring far ahead; the cap keeps the koi readable (no wagon-wheel strobing) while they catch up.
				this.spinVelocity = Math.max(-spring.maxVelocity, Math.min(spring.maxVelocity, velocity));
				this.extraSpin = velocity === this.spinVelocity ? spin : this.extraSpin + this.spinVelocity * h;
			} else {
				this.spinVelocity = velocity;
				this.extraSpin = spin;
			}
			this.time += h;
		}

		const scaleTarget = this.pressed ? PRESS_SCALE : 1;
		if (Math.abs(this.scale - scaleTarget) < PRESS_REST.offset && Math.abs(this.scaleVelocity) < PRESS_REST.velocity) {
			this.scale = scaleTarget;
			this.scaleVelocity = 0;
		}

		if (Math.abs(this.extraSpin - this.spinTarget) < SPIN_REST.offset && Math.abs(this.spinVelocity) < SPIN_REST.velocity) {
			// Settled on a whole number of extra turns: fold them away so the numbers stay small.
			const wholeTurns = Math.round(this.spinTarget / FULL_TURN) * FULL_TURN;
			this.extraSpin = this.spinTarget = this.spinTarget - wholeTurns;
			this.spinVelocity = 0;
		}
	}

	/** True while anything still moves, so the caller can skip frames once everything is at rest. */
	get isActive(): boolean {
		const scaleTarget = this.pressed ? PRESS_SCALE : 1;
		const isSpringMoving = this.scale !== scaleTarget || this.scaleVelocity !== 0 || this.extraSpin !== this.spinTarget || this.spinVelocity !== 0;
		const isEffectRunning =
			this.whipAt !== Infinity ||
			this.time - this.flashStartedAt < FLASH_DURATION ||
			this.time - this.pulseStartedAt < PULSE_DURATION ||
			this.slots.some((slot) => slot && this.time - slot.startedAt < STYLES[slot.style].duration);
		return this.pressed || isSpringMoving || isEffectRunning;
	}

	/** `discRadius` = radius of the yin-yang disc (design units); droplets fly out from its edge. */
	getView(discRadius: number): ClickView {
		const playing = STYLES[this.playing];
		const sinceFlash = this.time - this.flashStartedAt;
		const flash = sinceFlash < FLASH_DURATION ? Math.exp(-(((sinceFlash - playing.flash.peak) / playing.flash.width) ** 2)) : 0;
		const glintProgress = (sinceFlash - playing.glint.delay) / playing.glint.duration;
		const glint = glintProgress >= 0 && glintProgress < 1 ? smoothstep(glintProgress) : -1;
		const sincePulse = this.time - this.pulseStartedAt;
		// The wind-up: a quick pull back that the whip then carries through (a half sine over twice the wind-up time).
		const windUpSpec = playing.windUp;
		const sinceWindUp = this.time - this.windUpStartedAt;
		const windUp = windUpSpec && sinceWindUp < 2 * windUpSpec.seconds ? -windUpSpec.degrees * Math.sin((Math.PI * sinceWindUp) / (2 * windUpSpec.seconds)) : 0;

		const rings: Array<Ring> = [];
		const drops: Array<Drop> = [];
		const slashes: Array<Slash> = [];
		let split = 0;
		let shake = 0;
		let zan = NO_ZAN;
		let bleed = NO_BLEED;
		let surge = 0;
		let splash = -1;
		this.slots.forEach((slot, index) => {
			const spec = slot ? STYLES[slot.style] : playing;
			const age = slot ? this.time - slot.startedAt : Infinity;
			if (!slot || age >= spec.duration) {
				rings.push(NO_RING);
				for (let i = 0; i < DROPS_PER_SLOT; i++) drops.push(NO_DROP);
				slashes.push(NO_SLASH);
				return;
			}
			const random = createRandom(slot.seed);
			const ringAge = age - spec.ring.delay;
			rings.push(ringAge >= 0 && ringAge < spec.ring.duration ? getRing(ringAge, random, spec.ring) : NO_RING);
			const firstAngle = random() * Math.PI * 2;
			for (let i = 0; i < DROPS_PER_SLOT; i++) drops.push(getDrop(ringAge, i, firstAngle, discRadius, random, spec.drops));
			if (spec.slash) slashes.push(getSlash(age, index % 2 === 0 ? 1 : -1, (random() - 0.5) * 2 * spec.slash.tiltDegrees, spec.slash));
			else slashes.push(NO_SLASH);
			if (spec.cut) {
				split = Math.max(split, getCutSplit(age, spec.cut));
				shake += getCutShake(age, spec.cut);
			}
			if (spec.zan) {
				const slotZan = getZan(age, spec.zan);
				if (slotZan.opacity > zan.opacity) zan = slotZan;
			}
			if (spec.bleed) {
				const slotBleed = getBleed(age, spec.bleed);
				if (slotBleed.opacity > bleed.opacity) bleed = slotBleed;
			}
			if (spec.surge) {
				surge = Math.max(surge, spec.surge.lift * getSurge(age, spec.surge));
				const progress = (age - spec.surge.splashFrom) / (spec.surge.splashUntil - spec.surge.splashFrom);
				if (progress >= 0 && progress < 1 && (splash < 0 || progress < splash)) splash = progress;
			}
		});

		return {
			scale: this.scale,
			spin: this.extraSpin + windUp,
			flash,
			glint,
			rings,
			drops,
			slashes,
			split,
			shake,
			zan,
			bleed,
			surge,
			splash,
			pulse: sincePulse < PULSE_DURATION ? Math.sin((Math.PI * sincePulse) / PULSE_DURATION) : 0,
		};
	}
}

/** Where a burst's droplets come from and how far they fly. The click uses the defaults; the scenic intro adds a splash from the middle of the paper. */
export type BurstStyle = {
	/** Where droplets leave from, as a fraction of the disc radius. */
	dropStart: number;
	/** Scales how far droplets fly. */
	dropReach: number;
	/** Scales droplet size. */
	dropSize: number;
};

export const CLICK_BURST: BurstStyle = { dropStart: DROP.edgeFraction, dropReach: 1, dropSize: 1 };
function easeOutCubic(x: number): number {
	return 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
}

/** The slash arc `age` seconds after the click: the head races out, the dry tail chases it off the far end. */
function getSlash(age: number, side: 1 | -1, tilt: number, spec: SlashSpec): Slash {
	const t = age - spec.from;
	if (t <= 0 || t >= spec.tailDelay + spec.tailSeconds) return NO_SLASH;
	const head = easeOutCubic(t / spec.headSeconds);
	const tail = smoothstep((t - spec.tailDelay) / spec.tailSeconds);
	const opacity = 1 - smoothstep((t - spec.tailDelay - spec.tailSeconds * 0.6) / (spec.tailSeconds * 0.4));
	// The wet copy (a wide, pale bleed of the same stroke) soaks in fast, then dries off with the stroke.
	const wet = spec.wet * smoothstep(t / 0.08) * opacity;
	return { head, tail, opacity, side, tilt, weight: spec.weight, wet };
}

/** The halves part fast and snap back with a small overshoot (a damped bump peaking at `cut.peak`). */
function getCutSplit(age: number, cut: CutSpec): number {
	const t = age - cut.from;
	if (t <= 0 || t >= cut.duration - cut.from) return 0;
	const rise = cut.peak - cut.from;
	const bump = (t / rise) * Math.exp(1 - t / rise);
	const settle = 1 - smoothstep((t - cut.settleFrom) / (cut.duration - cut.from - cut.settleFrom));
	return cut.distance * bump * settle;
}

/** One sharp jolt of the tile along the cut, rung out quickly. */
function getCutShake(age: number, cut: CutSpec): number {
	const t = age - cut.from;
	if (t <= 0 || t >= cut.duration - cut.from) return 0;
	return cut.jolt * Math.exp(-t / cut.joltDecay) * Math.sin((2 * Math.PI * t) / cut.joltPeriod);
}

function getZan(age: number, zan: ZanSpec): Zan {
	const t = age - zan.from;
	if (t <= 0 || age >= zan.outUntil) return NO_ZAN;
	const enter = smoothstep(t / zan.inSeconds);
	const leave = 1 - smoothstep((age - zan.holdUntil) / (zan.outUntil - zan.holdUntil));
	return { opacity: enter * leave, scale: zan.size * (zan.startScale - (zan.startScale - 1) * easeOutCubic(t / zan.inSeconds)) };
}

/** The ink halo: a wash that spreads past the ring (a bokashi gradation in the print look), pooling in fast and drying out slow. */
function getBleed(age: number, bleed: BleedSpec): Bleed {
	const t = age - bleed.from;
	if (t <= 0 || age >= bleed.outUntil) return NO_BLEED;
	const progress = t / (bleed.outUntil - bleed.from);
	const enter = smoothstep(t / bleed.inSeconds);
	return { radius: bleed.startRadius + bleed.growth * easeOutCubic(progress), opacity: bleed.peak * enter * (1 - smoothstep(progress)) };
}

/** The great wave heaves up and settles back: a smooth bump from `from` through `peakAt` to `until`. */
function getSurge(age: number, surge: SurgeSpec): number {
	if (age <= surge.from || age >= surge.until) return 0;
	return age < surge.peakAt
		? smoothstep((age - surge.from) / (surge.peakAt - surge.from))
		: 1 - smoothstep((age - surge.peakAt) / (surge.until - surge.peakAt));
}

/** How long one burst's ripple and droplets last (s). */
export const BURST_DURATION = RING_DURATION;

/** Ripple + droplets `age` seconds after a burst began (the same shapes as a click, replayable without the simulation). */
export function getBurst(age: number, seed: number, discRadius: number, style: BurstStyle = CLICK_BURST): { ring: Ring; drops: Array<Drop> } {
	if (age < 0 || age >= RING_DURATION) return { ring: NO_RING, drops: Array.from({ length: DROPS_PER_SLOT }, () => NO_DROP) };
	const random = createRandom(seed);
	const ring = getRing(age, random, SM_RING);
	const firstAngle = random() * Math.PI * 2;
	const drops = Array.from({ length: DROPS_PER_SLOT }, (_, i) => getDrop(age, i, firstAngle, discRadius, random, style));
	return { ring, drops };
}

type RingSpec = Pick<StyleSpec["ring"], "duration" | "travelShare" | "startRadius" | "widthScale">;

function getRing(age: number, random: () => number, spec: RingSpec): Ring {
	const progress = age / spec.duration;
	return {
		radius: spec.startRadius + RING.travel * spec.travelShare * (1 - (1 - progress) ** RING.radiusCurve),
		width: (RING.startWidth + RING.widthRange * (1 - progress) ** RING.widthCurve) * spec.widthScale,
		opacity: Math.min(1, age / RING.fadeInSeconds) * (1 - progress) ** RING.fadeOutCurve,
		rotation: random() * 360 + RING.driftDegPerSecond * age,
	};
}

/** The random draws happen in a fixed order (angle jitter, reach, size, delay) so replays are identical. */
function getDrop(age: number, index: number, firstAngle: number, discRadius: number, random: () => number, style: BurstStyle = CLICK_BURST): Drop {
	const angle = firstAngle + (index / DROPS_PER_SLOT) * Math.PI * 2 + (random() - 0.5) * DROP.angleJitter;
	const reach = (DROP.reach.min + random() * DROP.reach.spread) * style.dropReach;
	const size = (DROP.size.min + random() * DROP.size.spread) * style.dropSize;
	const delay = DROP.delay.min + random() * DROP.delay.spread;

	const flightTime = age - delay;
	if (flightTime <= 0 || flightTime > DROP_DURATION) return NO_DROP;

	const distance = discRadius * style.dropStart + reach * (1 - Math.exp(-flightTime / DROP.dragSeconds));
	const progress = flightTime / DROP_DURATION;
	const grow = 0.6 + 0.4 * Math.min(1, flightTime / DROP.growSeconds);
	return {
		x: Math.cos(angle) * distance,
		y: Math.sin(angle) * distance,
		radius: size * (1 - progress) ** DROP.shrinkCurve * grow,
		opacity: progress < DROP.fadeStart ? 1 : 1 - (progress - DROP.fadeStart) / (1 - DROP.fadeStart),
	};
}

export type ClickEvent = { at: number; hold?: number };

/** Hold time (s) before a synthetic click, so the press squash is visible first. */
const DEFAULT_HOLD = 0.09;

/**
 * Deterministic replay for tests and frame-exact exports: clicks at `at` seconds (pressed `hold` s before).
 * Clicks before `effectsFrom` (the end of the intro) only squash, like the live component.
 */
/**
 * Replays synthetic clicks up to `elapsed` (debug / export). `allowsEffects(t)` says whether a click at `t` plays the full
 * effect (after the intro, and not during a break-loop clash) or only squashes.
 */
export function simulateClicks(
	clicks: Array<ClickEvent>,
	elapsed: number,
	discRadius: number,
	allowsEffects: (time: number) => boolean,
	reduced = false,
	style: ClickStyle = DEFAULT_CLICK_STYLE,
): ClickView {
	const sim = new ClickSim();
	sim.style = style;
	const events: Array<{ at: number; kind: "press" | "click" }> = [];
	for (const click of clicks) events.push({ at: click.at - (click.hold ?? DEFAULT_HOLD), kind: "press" }, { at: click.at, kind: "click" });
	events.sort((a, b) => a.at - b.at);

	let next = 0;
	for (let t = 0; t < elapsed; t += PHYSICS_STEP) {
		for (let event = events[next]; event && event.at <= t; event = events[++next]) {
			if (event.kind === "press") {
				if (!reduced) sim.press();
			} else if (reduced) sim.pulse();
			else if (allowsEffects(t)) sim.click();
			else sim.release();
		}
		sim.step(PHYSICS_STEP);
	}
	return sim.getView(discRadius);
}
