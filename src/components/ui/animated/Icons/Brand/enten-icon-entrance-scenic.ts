import { BURST_DURATION, DROPS_PER_SLOT, getBurst, NO_DROP, NO_RING, SLOT_COUNT, type BurstStyle } from "./enten-icon-click.ts";
import type { EntenArt } from "./enten-icon-art.ts";
import { easeOutBack, getDecayingSpinAngle, progress, ring } from "./enten-icon-easing.ts";
import { addSteadyDetails, clamp01, FULL_TURN, getSpinTime, NO_GLINT, SETTLED_POSE, smoothstep, type Pose, type TimelineOptions } from "./enten-icon-motion.ts";

/**
 * The scenic intro for EntenIcon: a vermilion ink drop falls on blank washi and blooms into the disc, the black koi
 * whirls in and locks into the yin-yang, Magatsumi slashes in and cuts the disc (it splits, then heals), and the
 * spin settles to its steady pace. Pure functions of time, like the simple intro; no DOM, no state.
 *
 * Beats (seconds):
 *
 *   0.00 ─ 0.34  ANTICIPATION  the drop falls, faster and faster, stretching as it goes
 *   0.34         IMPACT 1      it lands: a spray of droplets, a soft dip of the whole tile
 *   0.34 ─ 0.80  BLOOM         the red koi blooms out of the drop and overshoots a touch before it settles
 *   0.34 ─ 2.00  SPIN          the koi turn fast and slow down to exactly the steady pace
 *   0.52 ─ 1.08  SWIRL         the black koi spirals in, overshoots and locks into the yin-yang
 *   0.84 ─ 0.96  SLASH         the katana is drawn on in one stroke, a streak runs across the tile, the blade glows
 *   0.92         IMPACT 2      the cut: the halves jump apart across the blade, the tile jolts, ripple and droplets burst
 *   0.92 ─ 2.00  SETTLE        the halves heal with a spring, the tail fins whip and calm, the sword settles
 *   2.00         HAND-OFF      every channel is at its neutral value, the spin is at its steady pace
 */

/** Total length of the scenic intro (s). */
export const SCENIC_DURATION = 2;

const BEAT = {
	dropFall: { from: 0, to: 0.34 },
	impact: 0.34,
	bloom: { from: 0.34, to: 0.8 },
	spin: { from: 0.34, to: SCENIC_DURATION },
	swirl: { from: 0.52, to: 1.08 },
	slash: { from: 0.84, to: 0.96 },
	slide: { from: 0.84, to: 1.5 },
	cut: 0.92,
	fins: { from: 0.95, to: 1.2 },
	details: { from: 1.0, to: 1.25 },
	flash: { peak: 0.94, spread: 0.01, from: 0.8, until: 1.3 },
	glint: { from: 1.3, duration: 0.55 },
	streak: { from: 0.8, to: 0.98, fadeUntil: 1.3 },
} as const;

/** Rotation: it starts at `kick` extra degrees/s over the steady pace and the surplus fades out with this exponent. */
const SPIN = { fadeExponent: 3, extraTurnDegrees: 270, extraTurnDegreesWhenStill: FULL_TURN } as const;

/** The ink drop: radius, how far it stretches in flight, and how quickly it dissolves into the bloom. */
export const INK_DROP = { radius: 26, glyphRadius: 38, startY: -50, stretch: 1.3, dissolve: 0.05 } as const;

/** Overshoot of the eased-out-back curves (higher = the bloom / swirl / slide swing further past their rest). */
const OVERSHOOT = { bloom: 1.5, swirl: 1.3, slide: 1.1 } as const;

const BLACK = { swirlDegrees: 210, startScale: 0.5, fadeInShare: 0.3 } as const;

/** The cut: halves jump apart by `distance` canvas units, perpendicular to the blade, then spring back (decay s, period s). */
const CUT = { distance: 34, decay: 0.16, period: 0.46 } as const;
const TILE_DIP = [
	{ at: BEAT.impact, depth: 0.014, decay: 0.1, period: 0.3 },
	{ at: BEAT.cut, depth: 0.03, decay: 0.12, period: 0.36 },
] as const;
const TILE_SHAKE = { at: BEAT.cut, distance: 7, degrees: 0.7, decay: 0.09, period: 0.13 } as const;

/** The sword starts this far back along its own axis and slides forward as it is drawn on. */
export const SCENIC_SLIDE = 110;

const FIN_WHIP = { degrees: 14, period: 0.4, fadeExponent: 2 } as const;

/** Everything that rings (dips, shake, split) is forced to zero over the last stretch, so the hand-off is exact. */
const SETTLE_FROM = 1.65;

/** The droplets the landing drop splashes (they fly out from the middle, past the blooming disc) and the cut's burst (a click-sized one). */
const SPLASH_DROPS: BurstStyle = { dropStart: 0.1, dropReach: 3, dropSize: 1.15 };
const CUT_BURST: BurstStyle = { dropStart: 0.8, dropReach: 1.1, dropSize: 1 };
const BURST_SEEDS = { drop: 4421, cut: 9137 } as const;

/** Radius of the falling ink drop (a bigger one for the glyph drawing, so it still reads). */
export function getInkDropRadius(art: EntenArt): number {
	return art.isGlyph ? INK_DROP.glyphRadius : INK_DROP.radius;
}

/** 1 until `SETTLE_FROM`, then eases to exactly 0 at the end of the intro. */
function settleWindow(elapsed: number): number {
	return 1 - smoothstep((elapsed - SETTLE_FROM) / (SCENIC_DURATION - SETTLE_FROM));
}

function getKoiAngle(elapsed: number, spin: boolean, turnSeconds: number): number {
	const steadySpeed = spin ? FULL_TURN / turnSeconds : 0;
	const extraDegrees = spin ? SPIN.extraTurnDegrees : SPIN.extraTurnDegreesWhenStill;
	return getDecayingSpinAngle(elapsed, steadySpeed, { span: BEAT.spin, extraDegrees, fadeExponent: SPIN.fadeExponent });
}

/** Droplets for both impacts and the cut's ripple, in the slot layout the click effects use. */
function getIntroEffects(elapsed: number, discRadius: number, isGlyph: boolean): Pose["effects"] {
	if (elapsed < BEAT.impact || elapsed > BEAT.cut + BURST_DURATION) return null;
	const splash = getBurst(elapsed - BEAT.impact, BURST_SEEDS.drop, discRadius, SPLASH_DROPS);
	const cut = getBurst(elapsed - BEAT.cut, BURST_SEEDS.cut, discRadius, CUT_BURST);

	const rings = Array.from({ length: SLOT_COUNT }, () => NO_RING);
	const drops = Array.from({ length: SLOT_COUNT * DROPS_PER_SLOT }, () => NO_DROP);
	// Only the cut sends a ripple: the landing drop has the bloom itself, and a ring there would sit on top of the red disc.
	rings[0] = cut.ring;
	// At glyph sizes the droplets are specks that only add noise: the ripples and the split carry the impact.
	if (!isGlyph) {
		splash.drops.forEach((drop, index) => {
			drops[index] = drop;
		});
		cut.drops.forEach((drop, index) => {
			drops[DROPS_PER_SLOT + index] = drop;
		});
	}
	return { rings, drops };
}

export type ScenicOptions = TimelineOptions & {
	/** The drawing in use: its disc size, centre and glyph flag shape the drop, bloom and droplets. */
	art: EntenArt;
};

/** The pose before the intro starts: blank washi (the drop has not appeared yet). */
export function getScenicBlankPose(options: ScenicOptions): Pose {
	return getScenicPoseAt(0, options);
}

/** Pose `elapsed` seconds into the scenic intro. After `SCENIC_DURATION` this is the steady state. */
export function getScenicPoseAt(elapsed: number, options: ScenicOptions): Pose {
	const { spin, turnSeconds, art } = options;
	const pose: Pose = { ...SETTLED_POSE };
	pose.angle = getKoiAngle(elapsed, spin, turnSeconds);

	if (elapsed < SCENIC_DURATION) Object.assign(pose, getIntroChannels(elapsed, art));
	if (spin) addSteadyDetails(pose, getSpinTime(elapsed, SCENIC_DURATION));
	return pose;
}

function getIntroChannels(elapsed: number, art: EntenArt): Partial<Pose> {
	const { isGlyph, discRadius } = art;
	const centerY = art.center[1];
	const hasLanded = elapsed >= BEAT.impact;
	const fall = progress(elapsed, BEAT.dropFall);
	const bloom = progress(elapsed, BEAT.bloom);
	const swirl = easeOutBack(progress(elapsed, BEAT.swirl), OVERSHOOT.swirl);
	const slash = progress(elapsed, BEAT.slash);
	const slide = easeOutBack(progress(elapsed, BEAT.slide), OVERSHOOT.slide);
	const settle = settleWindow(elapsed);
	const dropRadius = getInkDropRadius(art);

	// Tile: two soft dips (landing, cut) and a short shake along the cut.
	const dip = TILE_DIP.reduce((sum, { at, depth, decay, period }) => sum + depth * ring(elapsed - at, decay, period), 0);
	const shake = ring(elapsed - TILE_SHAKE.at, TILE_SHAKE.decay, TILE_SHAKE.period) * settle;

	const finProgress = progress(elapsed, BEAT.fins);
	const whipAge = elapsed - BEAT.fins.from;
	const whipFade = (1 - clamp01(whipAge / (SCENIC_DURATION - BEAT.fins.from))) ** FIN_WHIP.fadeExponent;
	const whip = whipAge > 0 ? FIN_WHIP.degrees * whipFade * Math.sin((2 * Math.PI * whipAge) / FIN_WHIP.period) : 0;

	const isFlashing = elapsed > BEAT.flash.from && elapsed < BEAT.flash.until;
	const glintProgress = (elapsed - BEAT.glint.from) / BEAT.glint.duration;

	return {
		tileScale: 1 - dip * settle,
		tileShake: TILE_SHAKE.distance * shake,
		tileRotate: TILE_SHAKE.degrees * shake,

		// The disc: nothing until the drop lands, then it blooms out of the drop's size.
		bloom: hasLanded ? (dropRadius / discRadius) * (1 - easeOutBack(bloom, OVERSHOOT.bloom)) + easeOutBack(bloom, OVERSHOOT.bloom) : 0,
		blackAngle: -BLACK.swirlDegrees * (1 - swirl),
		// No overshoot in size (the black half would poke out of the red disc); the swirl's own overshoot is enough.
		blackScale: BLACK.startScale + (1 - BLACK.startScale) * Math.min(1, swirl),
		blackOpacity: smoothstep(progress(elapsed, BEAT.swirl) / BLACK.fadeInShare),
		split: CUT.distance * ring(elapsed - BEAT.cut, CUT.decay, CUT.period) * settle,

		finOpacity: smoothstep(finProgress),
		detailOpacity: smoothstep(progress(elapsed, BEAT.details)),
		fin: whip,

		dropY: INK_DROP.startY + (centerY - INK_DROP.startY) * fall ** 2,
		dropStretch: 1 + INK_DROP.stretch * fall,
		dropOpacity: hasLanded ? 1 - clamp01((elapsed - BEAT.impact) / INK_DROP.dissolve) : 1,

		draw: smoothstep(slash),
		slide: SCENIC_SLIDE * (1 - slide),
		streak: elapsed >= BEAT.streak.from && elapsed < BEAT.streak.fadeUntil ? progress(elapsed, BEAT.streak) : -1,
		flash: isFlashing ? Math.exp(-((elapsed - BEAT.flash.peak) ** 2) / BEAT.flash.spread) : 0,
		glint: glintProgress >= 0 && glintProgress < 1 ? smoothstep(glintProgress) : NO_GLINT,
		effects: getIntroEffects(elapsed, discRadius, isGlyph),
	};
}
