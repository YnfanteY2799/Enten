import { BURST_DURATION, DROPS_PER_SLOT, getBurst, NO_DROP, NO_RING, SLOT_COUNT, type BurstStyle } from "./enten-icon-click.ts";
import type { EntenArt } from "./enten-icon-art.ts";
import { easeOutBack, getDecayingSpinAngle, progress, ring, type Span } from "./enten-icon-easing.ts";
import { addSteadyDetails, clamp01, FULL_TURN, getSpinTime, NO_GLINT, SETTLED_POSE, smoothstep, type Pose, type TimelineOptions } from "./enten-icon-motion.ts";
import { UKIYOE_LEAP_FROM } from "./art/ukiyoe-wave.ts";

/**
 * The "scenicUkiyoE" intro: the icon is pulled as a woodblock print, block by block, and then comes alive.
 *
 * It follows the order a print is really made in (and the Enten myth: 淵 the abyss below, 天 heaven above):
 * the registration marks (kentō) are cut, the indigo keyblock prints the outlines, the sky is wiped in with a graded
 * ichimonji bokashi and the mist bands are laid, then the colour blocks register one by one: the Prussian-blue great
 * wave (after Hokusai) and the vermilion sun, which is the red koi. The black koi leaps out of the curl of the wave and
 * locks into the yin-yang, Magatsumi cuts the wave in two, the artist's seal is stamped, and the print dissolves
 * (wave sinks, mist parts, sky fades) into the living icon spinning at its steady pace.
 *
 * Beats (seconds):
 *
 *   0.00 ─ 0.20  ANTICIPATION  the kentō registration marks print faintly; the tile dips as the first block is pressed
 *   0.16 ─ 0.60  KEYBLOCK      indigo keylines are rubbed on left → right (wave, claws, the sun's ring)
 *   0.50 ─ 0.90  BOKASHI       the sky's graded blue is wiped in; the pink suyari-gasumi mist slides into place
 *   0.74 ─ 1.06  COLOUR        the wave's blues and foam, then the vermilion sun, each pressed slightly off-register
 *                              and snapping onto the keyline, with a press dip per block
 *   1.04 ─ 1.50  LEAP          spray bursts off the crest; the black koi leaps out of the curl, tumbling, and locks in
 *   1.04 ─ 2.60  SPIN          the koi turn fast and slow down to exactly the steady pace
 *   1.42 ─ 1.54  CUT           Magatsumi is drawn through the wave: streak, flash, the wave splits, the tile jolts
 *   1.70         SEAL          the 淵天 seal is stamped top-left
 *   1.78 ─ 2.56  RESOLVE       the wave halves sink, the mist parts, sky, keylines and seal fade, the fins whip in
 *   2.60         HAND-OFF      every channel is at its neutral value, the spin is at its steady pace
 */

/** Total length of the ukiyo-e intro (s). */
export const UKIYOE_DURATION = 2.6;

const BEAT = {
	kento: { from: 0.02, to: 0.2 },
	keyline: { from: 0.16, to: 0.6 },
	sky: { from: 0.5, to: 0.86 },
	mist: { from: 0.56, to: 0.9 },
	wave: { from: 0.74, to: 0.98 },
	sun: { from: 0.82, to: 1.06 },
	leap: { from: 1.04, to: 1.5 },
	spray: { from: 1.04, to: 1.52 },
	spin: { from: 1.04, to: UKIYOE_DURATION },
	slash: { from: 1.42, to: 1.54 },
	slide: { from: 1.42, to: 1.95 },
	cut: 1.5,
	waveSplit: { from: 1.5, to: 1.75 },
	details: { from: 1.5, to: 1.78 },
	fins: { from: 1.56, to: 1.86 },
	sunRingFade: { from: 1.5, to: 1.9 },
	seal: { from: 1.7, to: 1.92 },
	sealFade: { from: 2.2, to: 2.56 },
	resolve: { from: 1.78, to: 2.5 },
	flash: { peak: 1.52, spread: 0.01, from: 1.38, until: 1.85 },
	streak: { from: 1.38, to: 1.56, fadeUntil: 1.85 },
	glint: { from: 1.98, duration: 0.55 },
} as const satisfies Record<string, Span | number | object>;

/** Each block pressed by the baren gives the tile a small dip; the cut a bigger one and a shake along the blade. */
const PRESS = { decay: 0.08, period: 0.26 } as const;
const TILE_DIP = [
	{ at: 0.18, depth: 0.012 },
	{ at: 0.56, depth: 0.008 },
	{ at: 0.78, depth: 0.01 },
	{ at: 0.86, depth: 0.01 },
	{ at: BEAT.cut, depth: 0.026 },
	{ at: 1.72, depth: 0.012 },
] as const;
const TILE_SHAKE = { at: BEAT.cut, distance: 6, degrees: 0.6, decay: 0.09, period: 0.13 } as const;
/** Everything that rings is forced to zero over the last stretch, so the hand-off is exact. */
const SETTLE_FROM = 2.15;

const SPIN = { fadeExponent: 3, extraTurnDegrees: 300, extraTurnDegreesWhenStill: FULL_TURN } as const;

/**
 * Misregistration: each colour block lands this far off (canvas units) and slides onto its keyline, the way a print
 * shifts until the paper sits in the kentō. Overshoot of that slide.
 */
const REGISTER = { wave: [10, -7], sun: [18, -12], overshoot: 1.2, fadeInShare: 0.3 } as const;

/** The black koi's leap: it starts small, in the curl of the wave, and arcs up into the yin-yang while tumbling. */
const LEAP = { easeExponent: 2.2, startScale: 0.28, lift: [36, -150], tumbleDegrees: -420, overshoot: 1.3, fadeInShare: 0.12 } as const;

/** The cut opens the wave this far, then the halves drift apart further and sink out of the tile as the print dissolves. */
const WAVE = { split: 44, drift: 120, sink: 860 } as const;
const MIST = { slideIn: 120, partOut: 300 } as const;
const SEAL = { startScale: 1.35, overshoot: 1.6, fadeInShare: 0.2 } as const;
const KENTO_OPACITY = 0.85;

/**
 * The koi are cut too: a smaller split than the scenic one, since the wave takes most of the blow. It is rung out by
 * `healedBy` (moving the halves repaints the textured koi layer, so it should not keep doing so invisibly for long).
 */
const KOI_CUT = { distance: 18, decay: 0.14, period: 0.42, healFrom: 1.85, healedBy: 2.1 } as const;
const FIN_WHIP = { degrees: 12, period: 0.4, fadeExponent: 2 } as const;
export const UKIYOE_SLIDE = 110;

/** Vermilion flecks off the cut: kept close to the disc, so they read as ink thrown by the blade, not confetti. */
const CUT_BURST: BurstStyle = { dropStart: 0.85, dropReach: 0.55, dropSize: 0.8 };
const CUT_SEED = 5281;

/** Channels of the print layers. `Pose.print` is `null` outside the intro, and the layers are not mounted then. */
export type PrintPose = {
	/** Opacity of the registration marks. */
	kento: number;
	/** 0–1: the keyblock rubbed on left → right. */
	keyline: number;
	/** 0–1: the sky's bokashi wiped in, and its opacity. */
	sky: number;
	skyOpacity: number;
	mistOpacity: number;
	/** How far each mist band is off its place, outward (canvas units). */
	mistShift: number;
	/** The wave's colour blocks: opacity and misregistration offset (canvas). */
	waveOpacity: number;
	/** Opacity of the whole wave (fills and keylines) as it dissolves at the end. */
	waveFade: number;
	waveShiftX: number;
	waveShiftY: number;
	/** The cut wave: halves pushed apart across the blade, and the whole wave sunk down (canvas units). */
	waveSplit: number;
	waveSink: number;
	/** 0–1 travel of the spray off the crest, or -1 for none. */
	spray: number;
	sunRing: number;
	sealScale: number;
	sealOpacity: number;
	/** The endless loop of the `ukiyoe` variant at rest (see `getPrintLoop`); absent = still. */
	loop?: PrintLoop;
};

/** The wave and the clouds of the `ukiyoe` variant at rest, always moving (canvas units / degrees, added on top of the print pose). */
export type PrintLoop = {
	waveX: number;
	waveY: number;
	waveRotate: number;
	/** The two mist bands drift against each other. */
	cloudLeft: number;
	cloudRight: number;
	/** 0–1 travel of a puff of spray thrown off the crest, or -1 between puffs. */
	spray: number;
};

/**
 * Every period divides the default 10 s turn, so the whole icon (koi, wave, clouds) repeats exactly every 10 s: a
 * GIF or video of one turn loops with no seam. The wave heaves in a slow ellipse (it lifts as it pushes forward) while
 * it rocks a little about its base; the mist bands drift gently, one against the other.
 */
export const PRINT_LOOP = {
	waveSeconds: 5,
	cloudSeconds: 10,
	wave: { x: 13, y: 15, rotateDegrees: 1.1, rotatePhase: -0.6 },
	cloud: { left: 52, right: 44, rightPhase: 1.3 },
	spray: { share: 0.55, phase: 0.1 },
	/** The loop eases in over this long, starting this long before the intro ends (so it never starts with a jolt). */
	easeIn: 1.4,
	easeInLead: 0.2,
} as const;

/** The loop `elapsed` seconds after the animation started, for an intro that lasts `introDuration` (0 = none). */
export function getPrintLoop(elapsed: number, introDuration: number): PrintLoop {
	const amplitude = smoothstep((elapsed - (introDuration - PRINT_LOOP.easeInLead)) / PRINT_LOOP.easeIn);
	const wave = (2 * Math.PI * elapsed) / PRINT_LOOP.waveSeconds;
	const cloud = (2 * Math.PI * elapsed) / PRINT_LOOP.cloudSeconds;
	const cycle = (elapsed / PRINT_LOOP.waveSeconds + PRINT_LOOP.spray.phase) % 1;
	return {
		waveX: amplitude * PRINT_LOOP.wave.x * Math.sin(wave),
		waveY: -amplitude * PRINT_LOOP.wave.y * Math.cos(wave),
		waveRotate: amplitude * PRINT_LOOP.wave.rotateDegrees * Math.sin(wave + PRINT_LOOP.wave.rotatePhase),
		cloudLeft: amplitude * PRINT_LOOP.cloud.left * Math.sin(cloud),
		cloudRight: -amplitude * PRINT_LOOP.cloud.right * Math.sin(cloud + PRINT_LOOP.cloud.rightPhase),
		spray: amplitude > 0.6 && cycle < PRINT_LOOP.spray.share ? cycle / PRINT_LOOP.spray.share : -1,
	};
}

export type UkiyoeOptions = TimelineOptions & {
	art: EntenArt;
	/** With `variant="ukiyoe"` the print is kept: the wave heals and settles low, the sky, mist, sun ring and seal stay. */
	keepPrint?: boolean;
};

/**
 * How the `ukiyoe` variant rests: the whole print stays on the tile, the great wave sunk this far (canvas units) so it
 * rolls along under the yin-yang and only laps the bottom of the sun disc.
 */
export const VARIANT_WAVE_SINK = 205;
/** The seal is smaller at rest than when it is stamped (a small hanko in the corner). */
export const VARIANT_SEAL_SCALE = 0.72;

/** The print layers of the `ukiyoe` variant at rest (where the ukiyo-e entrance ends with `keepPrint`). */
export const VARIANT_PRINT_POSE: PrintPose = {
	kento: 0,
	keyline: 1,
	sky: 1,
	skyOpacity: 1,
	mistOpacity: 1,
	mistShift: 0,
	waveOpacity: 1,
	waveFade: 1,
	waveShiftX: 0,
	waveShiftY: 0,
	waveSplit: 0,
	waveSink: VARIANT_WAVE_SINK,
	spray: -1,
	sunRing: 1,
	sealScale: VARIANT_SEAL_SCALE,
	sealOpacity: 1,
};

export function getUkiyoeBlankPose(options: UkiyoeOptions): Pose {
	return getUkiyoePoseAt(0, options);
}

/** Pose `elapsed` seconds into the ukiyo-e intro. After `UKIYOE_DURATION` this is the steady state. */
export function getUkiyoePoseAt(elapsed: number, options: UkiyoeOptions): Pose {
	const { spin, turnSeconds, art } = options;
	const pose: Pose = { ...SETTLED_POSE };
	const steadySpeed = spin ? FULL_TURN / turnSeconds : 0;
	const extraDegrees = spin ? SPIN.extraTurnDegrees : SPIN.extraTurnDegreesWhenStill;
	pose.angle = getDecayingSpinAngle(elapsed, steadySpeed, { span: BEAT.spin, extraDegrees, fadeExponent: SPIN.fadeExponent });

	if (elapsed < UKIYOE_DURATION) Object.assign(pose, getIntroChannels(elapsed, art, options.keepPrint ?? false));
	if (spin) addSteadyDetails(pose, getSpinTime(elapsed, UKIYOE_DURATION));
	return pose;
}

function settleWindow(elapsed: number): number {
	return 1 - smoothstep((elapsed - SETTLE_FROM) / (UKIYOE_DURATION - SETTLE_FROM));
}

/** Misregistered → in register: the remaining offset share (1 → 0, swinging a touch past 0). */
function registerShare(share: number): number {
	return 1 - easeOutBack(share, REGISTER.overshoot);
}

function getIntroChannels(elapsed: number, art: EntenArt, keepPrint: boolean): Partial<Pose> {
	const settle = settleWindow(elapsed);
	const dip = TILE_DIP.reduce((sum, { at, depth }) => sum + depth * ring(elapsed - at, PRESS.decay, PRESS.period), 0);
	const shake = ring(elapsed - TILE_SHAKE.at, TILE_SHAKE.decay, TILE_SHAKE.period) * settle;

	// The sun (red koi) registers onto its ring.
	const sun = progress(elapsed, BEAT.sun);
	const sunOff = elapsed < BEAT.sun.from ? 1 : registerShare(sun);

	// The black koi leaps from the curl of the wave: position eases out fast, the tumble overshoots and settles.
	const leap = progress(elapsed, BEAT.leap);
	const travel = 1 - (1 - leap) ** LEAP.easeExponent;
	const arc = Math.sin(Math.PI * travel);
	const [startX, startY] = [UKIYOE_LEAP_FROM[0] - art.center[0], UKIYOE_LEAP_FROM[1] - art.center[1]];

	const finProgress = progress(elapsed, BEAT.fins);
	const whipAge = elapsed - BEAT.fins.from;
	const whipFade = (1 - clamp01(whipAge / (UKIYOE_DURATION - BEAT.fins.from))) ** FIN_WHIP.fadeExponent;
	const whip = whipAge > 0 ? FIN_WHIP.degrees * whipFade * Math.sin((2 * Math.PI * whipAge) / FIN_WHIP.period) : 0;

	const slash = progress(elapsed, BEAT.slash);
	const slide = easeOutBack(progress(elapsed, BEAT.slide), 1.1);
	const isFlashing = elapsed > BEAT.flash.from && elapsed < BEAT.flash.until;
	const glintProgress = (elapsed - BEAT.glint.from) / BEAT.glint.duration;

	return {
		wipe: 1,
		tileScale: 1 - dip * settle,
		tileShake: TILE_SHAKE.distance * shake,
		tileRotate: TILE_SHAKE.degrees * shake,

		redOpacity: smoothstep(sun / REGISTER.fadeInShare),
		redShiftX: REGISTER.sun[0] * sunOff,
		redShiftY: REGISTER.sun[1] * sunOff,

		blackOpacity: smoothstep(leap / LEAP.fadeInShare),
		blackScale: LEAP.startScale + (1 - LEAP.startScale) * travel,
		blackAngle: LEAP.tumbleDegrees * (1 - easeOutBack(leap, LEAP.overshoot)),
		blackShiftX: startX * (1 - travel) + LEAP.lift[0] * arc,
		blackShiftY: startY * (1 - travel) + LEAP.lift[1] * arc,

		split:
			KOI_CUT.distance *
			ring(elapsed - BEAT.cut, KOI_CUT.decay, KOI_CUT.period) *
			(1 - smoothstep((elapsed - KOI_CUT.healFrom) / (KOI_CUT.healedBy - KOI_CUT.healFrom))),
		finOpacity: smoothstep(finProgress),
		detailOpacity: smoothstep(progress(elapsed, BEAT.details)),
		fin: whip,

		draw: smoothstep(slash),
		slide: UKIYOE_SLIDE * (1 - slide),
		streak: elapsed >= BEAT.streak.from && elapsed < BEAT.streak.fadeUntil ? progress(elapsed, BEAT.streak) : -1,
		flash: isFlashing ? Math.exp(-((elapsed - BEAT.flash.peak) ** 2) / BEAT.flash.spread) : 0,
		glint: glintProgress >= 0 && glintProgress < 1 ? smoothstep(glintProgress) : NO_GLINT,
		effects: getCutEffects(elapsed, art),
		print: keepPrint ? getKeptPrintPose(elapsed) : getPrintPose(elapsed),
	};
}

function getPrintPose(elapsed: number): PrintPose {
	const resolve = progress(elapsed, BEAT.resolve);
	const fadeOut = 1 - smoothstep(resolve);
	// The wave (fills and keylines) stays solid while it sinks and only fades over the last stretch, once mostly gone.
	const waveFade = 1 - smoothstep((resolve - 0.7) / 0.3);
	const wave = progress(elapsed, BEAT.wave);
	const waveOff = elapsed < BEAT.wave.from ? 1 : registerShare(wave);
	const mist = progress(elapsed, BEAT.mist);
	const seal = progress(elapsed, BEAT.seal);
	const spray = progress(elapsed, BEAT.spray);
	const opened = 1 - (1 - progress(elapsed, BEAT.waveSplit)) ** 3;

	return {
		kento: KENTO_OPACITY * smoothstep(progress(elapsed, BEAT.kento)) * (1 - smoothstep(resolve * 2)),
		keyline: smoothstep(progress(elapsed, BEAT.keyline)),
		sky: smoothstep(progress(elapsed, BEAT.sky)),
		skyOpacity: fadeOut,
		mistOpacity: smoothstep(mist / 0.5) * fadeOut,
		mistShift: MIST.slideIn * (1 - easeOutBack(mist, 0.6)) + MIST.partOut * resolve ** 2,
		waveOpacity: smoothstep(wave / REGISTER.fadeInShare),
		waveFade,
		waveShiftX: REGISTER.wave[0] * waveOff,
		waveShiftY: REGISTER.wave[1] * waveOff,
		waveSplit: WAVE.split * opened + WAVE.drift * resolve ** 2,
		waveSink: WAVE.sink * resolve ** 2.2,
		spray: elapsed >= BEAT.spray.from && spray < 1 ? spray : -1,
		sunRing: 1 - smoothstep(progress(elapsed, BEAT.sunRingFade)),
		sealScale: SEAL.startScale - (SEAL.startScale - 1) * easeOutBack(seal, SEAL.overshoot),
		sealOpacity: smoothstep(seal / SEAL.fadeInShare) * (1 - smoothstep(progress(elapsed, BEAT.sealFade))),
	};
}

/**
 * The same print, kept (the `ukiyoe` variant): instead of dissolving, the cut wave closes up again and settles low under
 * the disc, and the sky, mist, sun ring and seal stay. At the end it is exactly `VARIANT_PRINT_POSE`.
 */
function getKeptPrintPose(elapsed: number): PrintPose {
	const print = getPrintPose(elapsed);
	const resolve = smoothstep(progress(elapsed, BEAT.resolve));
	const mist = progress(elapsed, BEAT.mist);
	const opened = 1 - (1 - progress(elapsed, BEAT.waveSplit)) ** 3;
	return {
		...print,
		skyOpacity: 1,
		mistOpacity: smoothstep(mist / 0.5),
		mistShift: MIST.slideIn * (1 - easeOutBack(mist, 0.6)),
		waveFade: 1,
		waveSplit: WAVE.split * opened * (1 - resolve),
		waveSink: VARIANT_WAVE_SINK * resolve,
		sunRing: 1,
		sealScale: print.sealScale * (1 - (1 - VARIANT_SEAL_SCALE) * resolve),
		sealOpacity: smoothstep(progress(elapsed, BEAT.seal) / SEAL.fadeInShare),
	};
}

/** Vermilion droplets thrown off the cut (the click burst), on the full drawing only. */
function getCutEffects(elapsed: number, art: EntenArt): Pose["effects"] {
	if (art.isGlyph || elapsed < BEAT.cut || elapsed > BEAT.cut + BURST_DURATION) return null;
	const cut = getBurst(elapsed - BEAT.cut, CUT_SEED, art.discRadius, CUT_BURST);
	const rings = Array.from({ length: SLOT_COUNT }, () => NO_RING);
	const drops = Array.from({ length: SLOT_COUNT * DROPS_PER_SLOT }, () => NO_DROP);
	cut.drops.forEach((drop, index) => {
		drops[index] = drop;
	});
	return { rings, drops };
}
