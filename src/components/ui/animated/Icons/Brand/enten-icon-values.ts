import { motionValue, type MotionValue } from "motion/react";
import { CLICK_GLINT_SCALE, DROPS_PER_SLOT, NO_CLICK, SLOT_COUNT, type ClickView } from "./enten-icon-click.ts";
import type { EntenArt } from "./enten-icon-art.ts";
import { getInkDropRadius } from "./enten-icon-entrance-scenic.ts";
import type { PrintLoop, PrintPose } from "./enten-icon-entrance-ukiyoe.ts";
import { GOLDFISH, TRAIL_SHARE, type ClashPose } from "./enten-icon-break-loop.ts";
import type { SwordKind } from "./art/blade-shape.ts";
import { createSlashGeometry, slashPaths } from "./art/slash.ts";
import { NO_GLINT, smoothstep, VIEW_SIZE, type IntroEffects, type Pose } from "./enten-icon-motion.ts";

/**
 * The per-frame numbers the SVG is driven by.
 * They are motion values (not React state), so a 60 fps spin never re-renders the component.
 */

/** Ripples/drops below these are treated as invisible. */
const MIN_RING_OPACITY = 0.002;
const MIN_DROP_RADIUS = 0.2;

/** The reduced-motion pulse dims the icon by up to this much. */
const PULSE_DIM = 0.2;

/** Glint travels along the blade between these fractions of pommel → tip, overshooting the ends slightly. */
const GLINT_PATH = { from: 0.28, span: 0.72, overshoot: -0.03, overshootSpan: 1.06 } as const;

/** Smallest bloom scale drawn (a scale of exactly 0 makes the SVG transform singular). */
const MIN_BLOOM = 0.001;

/** The streak stays at full strength until this share of its run, then fades while it leaves the tile. */
const STREAK_FADE_FROM = 0.55;

/** The slash streak is a short dash (fraction of its line) that runs the whole line and out the far end. */
export const STREAK_LENGTH = 0.3;

type Display = "inline" | "none";

export type RingValues = { id: number; radius: MotionValue<number>; width: MotionValue<number>; opacity: MotionValue<number>; rotation: MotionValue<number> };
export type DropValues = { id: number; cx: MotionValue<number>; cy: MotionValue<number>; radius: MotionValue<number>; opacity: MotionValue<number> };
/** One click slash: the drawn stroke and its bright core (path data, rebuilt each frame only while it is drawn). */
export type SlashValues = { id: number; stroke: MotionValue<string>; core: MotionValue<string>; opacity: MotionValue<number>; wet: MotionValue<number> };

/** The glyph's slash is drawn heavier, like every other line of that drawing. */
const SLASH_WEIGHT = { full: 1, glyph: 1.7 } as const;

/** The ukiyo-e print layers. Mounted only while `isActive` (during that intro), so they cost nothing afterwards. */
export type PrintValues = {
	isActive: MotionValue<boolean>;
	kento: MotionValue<number>;
	/** Translation of the feathered wipe that reveals the keyblock / the sky (canvas units, left → right). */
	keylineWipe: MotionValue<number>;
	skyWipe: MotionValue<number>;
	skyOpacity: MotionValue<number>;
	mistOpacity: MotionValue<number>;
	/** Layer offsets are % of the layer box (they move whole `<svg>` layers, so the compositor does it without a repaint). */
	mistLeftX: MotionValue<string>;
	mistRightX: MotionValue<string>;
	waveOpacity: MotionValue<number>;
	waveShiftX: MotionValue<number>;
	waveShiftY: MotionValue<number>;
	/** The loop's rocking of the whole wave (degrees). */
	waveRotate: MotionValue<number>;
	/** Offset of each half of the cut wave (% of the layer), the sink included, and the whole wave's fade-out. */
	waveAX: MotionValue<string>;
	waveAY: MotionValue<string>;
	waveBX: MotionValue<string>;
	waveBY: MotionValue<string>;
	waveFade: MotionValue<number>;
	/** False until the cut: one whole wave layer; from the cut on, two masked halves that move apart. */
	isWaveCut: MotionValue<boolean>;
	sprayScale: MotionValue<number>;
	sprayY: MotionValue<string>;
	sprayX: MotionValue<string>;
	sprayOpacity: MotionValue<number>;
	sunRing: MotionValue<number>;
	sealScale: MotionValue<number>;
	sealOpacity: MotionValue<number>;
};

/** A piece of the broken sword, a goldfish, or the striker: a whole `<svg>` layer moved by the compositor (offsets in %). */
export type LayerMotion = { x: MotionValue<string>; y: MotionValue<string>; rotate: MotionValue<number>; opacity: MotionValue<number> };

/** The break loop's clash layers. Mounted only while `isActive` (about 1.5 s per clash), so the steady state is untouched. */
export type ClashValues = {
	isActive: MotionValue<boolean>;
	striker: MotionValue<SwordKind>;
	/** The sword being broken (its pieces). */
	broken: MotionValue<SwordKind>;
	strikerMotion: LayerMotion;
	pieces: Array<LayerMotion>;
	sparksScale: MotionValue<number>;
	sparksOpacity: MotionValue<number>;
	auraOpacity: MotionValue<number>;
	auraScale: MotionValue<number>;
	auraTurn: MotionValue<number>;
	fish: Array<LayerMotion>;
	/** Dash offsets of the goldfish trails and the calamity surge (paths with `pathLength={1}`). */
	trailOffset: MotionValue<number>;
	trailOpacity: MotionValue<number>;
	surgeOffset: MotionValue<number>;
	surgeOpacity: MotionValue<number>;
};

/** Most pieces a sword breaks into (the full drawing; the glyph snaps in two). */
export const MAX_SHARDS = 4;

/** Sparks grow out from the strike point from this scale. */
const SPARKS = { startScale: 0.25, growth: 1.05 } as const;

/** Width of the soft edge of the print wipes (canvas units). */
export const PRINT_WIPE_FEATHER = 220;

/** Spray off the crest: it grows out from the crest this much and falls back this far (canvas units). */
const SPRAY = { startScale: 0.35, growth: 1.25, rise: 90, fall: 260, fadeFrom: 0.55, loopFadeIn: 0.15 } as const;

/** Degrees the surging wave rocks back per canvas unit of lift. */
const SURGE_ROCK_PER_UNIT = 0.05;
const NO_PRINT_LOOP: PrintLoop = { waveX: 0, waveY: 0, waveRotate: 0, cloudLeft: 0, cloudRight: 0, spray: -1 };

export type EntenIconValues = {
	/** Stroke progress (0–1) of the circle mask that paints the koi on. */
	wipe: MotionValue<number>;
	/** Stroke progress (0–1) of the line mask that draws the katana on. */
	draw: MotionValue<number>;
	/** The wipe mask is removed once the circle is fully painted (cheaper while spinning). */
	isWipeActive: MotionValue<boolean>;
	flash: MotionValue<number>;
	bodyAngle: MotionValue<number>;
	finAngle: MotionValue<number>;
	pressScale: MotionValue<number>;
	pressOpacity: MotionValue<number>;
	glintX: MotionValue<number>;
	glintY: MotionValue<number>;
	glintScale: MotionValue<number>;
	glintOpacity: MotionValue<number>;
	ringsDisplay: MotionValue<Display>;
	rings: Array<RingValues>;
	dropsDisplay: MotionValue<Display>;
	drops: Array<DropValues>;
	slashDisplay: MotionValue<Display>;
	slashes: Array<SlashValues>;
	/** `lg` click: the ink halo around the ring (radius in canvas units). */
	bleedRadius: MotionValue<number>;
	bleedOpacity: MotionValue<number>;
	zanOpacity: MotionValue<number>;
	zanScale: MotionValue<number>;

	// Scenic intro only (neutral otherwise). Offsets of the halves are in the koi's own turning frame, in canvas units.
	/** Whole-tile shake as a % of the tile, and rotation in degrees. */
	tileX: MotionValue<string>;
	tileY: MotionValue<string>;
	tileRotate: MotionValue<number>;
	bloom: MotionValue<number>;
	redX: MotionValue<number>;
	redY: MotionValue<number>;
	blackX: MotionValue<number>;
	blackY: MotionValue<number>;
	blackAngle: MotionValue<number>;
	blackScale: MotionValue<number>;
	blackOpacity: MotionValue<number>;
	finOpacity: MotionValue<number>;
	detailOpacity: MotionValue<number>;
	inkDrop: { cy: MotionValue<number>; rx: MotionValue<number>; ry: MotionValue<number>; opacity: MotionValue<number> };
	slideX: MotionValue<number>;
	slideY: MotionValue<number>;
	streakOffset: MotionValue<number>;
	streakOpacity: MotionValue<number>;
	redOpacity: MotionValue<number>;
	print: PrintValues;

	// Break loop only (Magatsumi and no clash otherwise).
	sword: MotionValue<SwordKind>;
	clash: ClashValues;
};

export function createEntenIconValues(): EntenIconValues {
	const ring = (id: number): RingValues => ({ id, radius: motionValue(0), width: motionValue(0), opacity: motionValue(0), rotation: motionValue(0) });
	const drop = (id: number): DropValues => ({ id, cx: motionValue(0), cy: motionValue(0), radius: motionValue(0), opacity: motionValue(0) });

	return {
		wipe: motionValue(1),
		draw: motionValue(1),
		isWipeActive: motionValue(false),
		flash: motionValue(0),
		bodyAngle: motionValue(0),
		finAngle: motionValue(0),
		pressScale: motionValue(1),
		pressOpacity: motionValue(1),
		glintX: motionValue(0),
		glintY: motionValue(0),
		glintScale: motionValue(1),
		glintOpacity: motionValue(0),
		ringsDisplay: motionValue<Display>("none"),
		rings: Array.from({ length: SLOT_COUNT }, (_, id) => ring(id)),
		dropsDisplay: motionValue<Display>("none"),
		drops: Array.from({ length: SLOT_COUNT * DROPS_PER_SLOT }, (_, id) => drop(id)),
		slashDisplay: motionValue<Display>("none"),
		slashes: Array.from({ length: SLOT_COUNT }, (_, id) => ({
			id,
			stroke: motionValue("M0 0"),
			core: motionValue("M0 0"),
			opacity: motionValue(0),
			wet: motionValue(0),
		})),
		bleedRadius: motionValue(0),
		bleedOpacity: motionValue(0),
		zanOpacity: motionValue(0),
		zanScale: motionValue(1),

		tileX: motionValue("0%"),
		tileY: motionValue("0%"),
		tileRotate: motionValue(0),
		bloom: motionValue(1),
		redX: motionValue(0),
		redY: motionValue(0),
		blackX: motionValue(0),
		blackY: motionValue(0),
		blackAngle: motionValue(0),
		blackScale: motionValue(1),
		blackOpacity: motionValue(1),
		finOpacity: motionValue(1),
		detailOpacity: motionValue(1),
		inkDrop: { cy: motionValue(0), rx: motionValue(0), ry: motionValue(0), opacity: motionValue(0) },
		slideX: motionValue(0),
		slideY: motionValue(0),
		streakOffset: motionValue(STREAK_LENGTH),
		streakOpacity: motionValue(0),
		redOpacity: motionValue(1),
		print: createPrintValues(),
		sword: motionValue<SwordKind>("magatsumi"),
		clash: createClashValues(),
	};
}

function createLayerMotion(): LayerMotion {
	return { x: motionValue("0%"), y: motionValue("0%"), rotate: motionValue(0), opacity: motionValue(0) };
}

function createClashValues(): ClashValues {
	return {
		isActive: motionValue(false),
		striker: motionValue<SwordKind>("enten"),
		broken: motionValue<SwordKind>("magatsumi"),
		strikerMotion: createLayerMotion(),
		pieces: Array.from({ length: MAX_SHARDS }, createLayerMotion),
		sparksScale: motionValue(1),
		sparksOpacity: motionValue(0),
		auraOpacity: motionValue(0),
		auraScale: motionValue(1),
		auraTurn: motionValue(0),
		fish: GOLDFISH.map(createLayerMotion),
		trailOffset: motionValue(0),
		trailOpacity: motionValue(0),
		surgeOffset: motionValue(1),
		surgeOpacity: motionValue(0),
	};
}

function createPrintValues(): PrintValues {
	const zero = (): MotionValue<number> => motionValue(0);
	const still = (): MotionValue<string> => motionValue("0%");
	return {
		isActive: motionValue(false),
		kento: zero(),
		keylineWipe: zero(),
		skyWipe: zero(),
		skyOpacity: zero(),
		mistOpacity: zero(),
		mistLeftX: still(),
		mistRightX: still(),
		waveOpacity: zero(),
		waveShiftX: zero(),
		waveShiftY: zero(),
		waveRotate: zero(),
		waveAX: still(),
		waveAY: still(),
		waveBX: still(),
		waveBY: still(),
		waveFade: zero(),
		isWaveCut: motionValue(false),
		sprayScale: motionValue(1),
		sprayY: still(),
		sprayX: still(),
		sprayOpacity: zero(),
		sunRing: zero(),
		sealScale: motionValue(1),
		sealOpacity: zero(),
	};
}

/** Write one frame (timeline pose + click effects) into the motion values. */
export function applyPose(values: EntenIconValues, art: EntenArt, pose: Pose, click: ClickView = NO_CLICK): void {
	// A click glint takes over from the idle glint while it runs.
	const isClickGlint = click.glint >= 0;
	const glint = isClickGlint ? click.glint : pose.glint;
	const angle = pose.angle + click.spin;

	values.wipe.set(pose.wipe);
	values.isWipeActive.set(pose.wipe < 1);
	values.draw.set(pose.draw);
	values.flash.set(Math.max(pose.flash, click.flash));
	values.bodyAngle.set(angle % 360);
	values.finAngle.set((angle + pose.fin) % 360);
	values.pressScale.set(click.scale * pose.tileScale);
	values.pressOpacity.set(1 - PULSE_DIM * click.pulse);

	applyGlint(values, art, glint, isClickGlint ? CLICK_GLINT_SCALE : 1);
	const effects = pose.effects ? mergeEffects(click, pose.effects) : click;
	applyRings(values, effects);
	applyDrops(values, art, effects);
	applySlashes(values, art, click);
	values.bleedRadius.set(click.bleed.radius);
	values.bleedOpacity.set(click.bleed.opacity);
	values.zanOpacity.set(click.zan.opacity);
	values.zanScale.set(click.zan.scale);
	applyScenic(values, art, withClickCut(pose, click), angle);
}

/**
 * A click's cut parts the koi halves and jolts the tile on top of whatever the timeline does. The print's wave stays
 * whole: cutting it mounts two masked wave layers (fine once in the entrance, too costly and flickery on every click).
 */
function withClickCut(pose: Pose, click: ClickView): Pose {
	const hasSurge = pose.print !== null && (click.surge > 0 || click.splash >= 0);
	if (click.split === 0 && click.shake === 0 && !hasSurge) return pose;
	return {
		...pose,
		split: pose.split + click.split,
		tileShake: pose.tileShake + click.shake,
		print: hasSurge && pose.print ? withClickSurge(pose.print, click) : pose.print,
	};
}

/** The `lg` click's wave: it heaves up (and rocks back) on top of the loop, and throws its own spray puff. */
function withClickSurge(print: PrintPose, click: ClickView): PrintPose {
	const loop = print.loop ?? NO_PRINT_LOOP;
	return {
		...print,
		loop: {
			...loop,
			waveY: loop.waveY - click.surge,
			waveRotate: loop.waveRotate - click.surge * SURGE_ROCK_PER_UNIT,
			spray: click.splash >= 0 ? click.splash : loop.spray,
		},
	};
}

function applySlashes(values: EntenIconValues, art: EntenArt, click: ClickView): void {
	const anyVisible = click.slashes.some((slash) => slash.opacity > 0 && slash.head > slash.tail);
	values.slashDisplay.set(anyVisible ? "inline" : "none");
	if (!anyVisible) return;
	const weight = art.isGlyph ? SLASH_WEIGHT.glyph : SLASH_WEIGHT.full;
	click.slashes.forEach((slash, index) => {
		const target = values.slashes[index];
		if (!target) return;
		if (slash.opacity <= 0 || slash.head <= slash.tail) {
			target.opacity.set(0);
			target.wet.set(0);
			return;
		}
		const paths = slashPaths(createSlashGeometry(art.center, art.katanaRotation, slash.side, slash.tilt), slash.head, slash.tail, weight * slash.weight);
		target.stroke.set(paths.stroke);
		target.core.set(paths.core);
		target.opacity.set(slash.opacity);
		target.wet.set(slash.wet);
	});
}

/** Intro ripples/droplets use the first slots; a click (only possible after the intro) wins any slot it occupies. */
function mergeEffects(click: ClickView, intro: IntroEffects): ClickView {
	const rings = intro.rings.map((ring, index) => {
		const fromClick = click.rings[index];
		return fromClick && fromClick.opacity > 0 ? fromClick : ring;
	});
	const drops = intro.drops.map((drop, index) => {
		const fromClick = click.drops[index];
		return fromClick && fromClick.opacity > 0 ? fromClick : drop;
	});
	return { ...click, rings, drops };
}

/** The scenic channels. In the neutral pose every one of these is a no-op. */
function applyScenic(values: EntenIconValues, art: EntenArt, pose: Pose, angle: number): void {
	// The cut runs along the blade, so the halves part across it. That direction is fixed on screen, but the koi layer
	// turns, so it is converted into the koi's own frame.
	const [axisX, axisY] = getCutAxis(art.katanaRotation);
	const turn = ((angle + art.koiRotation) * Math.PI) / 180;
	const toLocal = (x: number, y: number): [number, number] => [Math.cos(turn) * x + Math.sin(turn) * y, -Math.sin(turn) * x + Math.cos(turn) * y];
	const [localX, localY] = toLocal(axisX, axisY);
	const [redShiftX, redShiftY] = toLocal(pose.redShiftX, pose.redShiftY);
	const [blackShiftX, blackShiftY] = toLocal(pose.blackShiftX, pose.blackShiftY);

	values.tileX.set(toPercent(axisX * pose.tileShake));
	values.tileY.set(toPercent(axisY * pose.tileShake));
	values.tileRotate.set(pose.tileRotate);

	values.bloom.set(Math.max(MIN_BLOOM, pose.bloom));
	values.blackX.set(localX * pose.split + blackShiftX);
	values.blackY.set(localY * pose.split + blackShiftY);
	values.redX.set(-localX * pose.split + redShiftX);
	values.redY.set(-localY * pose.split + redShiftY);
	values.redOpacity.set(pose.redOpacity);
	values.blackAngle.set(pose.blackAngle);
	values.blackScale.set(pose.blackScale);
	values.blackOpacity.set(pose.blackOpacity);
	values.finOpacity.set(pose.finOpacity);
	values.detailOpacity.set(pose.detailOpacity);

	// Area-preserving stretch: taller means narrower.
	const radius = getInkDropRadius(art);
	values.inkDrop.cy.set(pose.dropY);
	values.inkDrop.ry.set(radius * pose.dropStretch);
	values.inkDrop.rx.set(radius / Math.sqrt(pose.dropStretch));
	values.inkDrop.opacity.set(pose.dropOpacity);

	// The sword slides in along its own axis from behind (toward the pommel).
	const [alongX, alongY] = getAlongBlade(art.katanaRotation);
	values.slideX.set(-alongX * pose.slide);
	values.slideY.set(-alongY * pose.slide);

	const isStreaking = pose.streak >= 0;
	values.streakOpacity.set(isStreaking ? 1 - smoothstep((pose.streak - STREAK_FADE_FROM) / (1 - STREAK_FADE_FROM)) : 0);
	values.streakOffset.set(STREAK_LENGTH - (1 + STREAK_LENGTH) * Math.max(0, pose.streak));

	values.print.isActive.set(pose.print !== null);
	if (pose.print) applyPrint(values.print, art, pose.print);

	values.sword.set(pose.sword);
	// Kinds first, so the layers that mount when `isActive` flips already draw the right swords.
	if (pose.clash) applyClash(values.clash, pose.clash);
	values.clash.isActive.set(pose.clash !== null);
}

function setLayerMotion(target: LayerMotion, x: number, y: number, rotate: number, opacity: number): void {
	target.x.set(toPercent(x));
	target.y.set(toPercent(y));
	target.rotate.set(rotate);
	target.opacity.set(opacity);
}

/** The clash channels (only while one runs). */
function applyClash(values: ClashValues, clash: ClashPose): void {
	values.striker.set(clash.striker);
	values.broken.set(clash.broken);
	setLayerMotion(values.strikerMotion, clash.strikerX, clash.strikerY, clash.strikerRotate, clash.strikerOpacity);
	values.pieces.forEach((target, index) => {
		const piece = clash.pieces[index];
		if (piece) setLayerMotion(target, piece.x, piece.y, piece.rotate, piece.opacity);
		else target.opacity.set(0);
	});

	const isSparking = clash.sparks >= 0;
	values.sparksScale.set(SPARKS.startScale + SPARKS.growth * Math.sqrt(Math.max(0, clash.sparks)));
	values.sparksOpacity.set(isSparking ? 1 - clash.sparks ** 1.5 : 0);

	values.auraOpacity.set(clash.auraOpacity);
	values.auraScale.set(clash.auraScale);
	values.auraTurn.set(clash.auraTurn);

	// Each goldfish layer is drawn at the canvas centre heading +x, then moved and turned onto its spiral.
	values.fish.forEach((target, index) => {
		const fish = clash.fish[index];
		if (fish) setLayerMotion(target, fish.x - VIEW_SIZE / 2, fish.y - VIEW_SIZE / 2, fish.heading, fish.opacity);
		else target.opacity.set(0);
	});
	values.trailOffset.set(TRAIL_SHARE - clash.trail);
	values.trailOpacity.set(clash.trailOpacity);
	values.surgeOffset.set(1 - Math.max(0, clash.surge));
	values.surgeOpacity.set(clash.surge >= 0 ? clash.surgeOpacity : 0);
}

/** The ukiyo-e print channels (only while that intro runs). */
function applyPrint(values: PrintValues, art: EntenArt, print: PrintPose): void {
	const wipeTravel = VIEW_SIZE + PRINT_WIPE_FEATHER;
	values.kento.set(print.kento);
	values.keylineWipe.set(print.keyline * wipeTravel);
	values.skyWipe.set(print.sky * wipeTravel);
	values.skyOpacity.set(print.skyOpacity);
	values.mistOpacity.set(print.mistOpacity);
	const loop = print.loop ?? NO_PRINT_LOOP;
	values.mistLeftX.set(toPercent(-print.mistShift + loop.cloudLeft));
	values.mistRightX.set(toPercent(print.mistShift + loop.cloudRight));
	values.waveOpacity.set(print.waveOpacity);
	values.waveShiftX.set(print.waveShiftX);
	values.waveShiftY.set(print.waveShiftY);

	// Half A is on the black koi's side of the blade (the way the cut axis points), half B on the other.
	const [axisX, axisY] = getCutAxis(art.katanaRotation);
	values.waveAX.set(toPercent(axisX * print.waveSplit + loop.waveX));
	values.waveAY.set(toPercent(axisY * print.waveSplit + print.waveSink + loop.waveY));
	values.waveBX.set(toPercent(-axisX * print.waveSplit + loop.waveX));
	values.waveBY.set(toPercent(-axisY * print.waveSplit + print.waveSink + loop.waveY));
	values.waveRotate.set(loop.waveRotate);
	values.waveFade.set(print.waveFade);
	values.isWaveCut.set(print.waveSplit > 0);

	// The intro's burst, or (at rest) the loop's puffs; a puff fades in, the burst starts at full strength.
	const isLooping = print.spray < 0 && loop.spray >= 0;
	const sprayAt = isLooping ? loop.spray : print.spray;
	const isSpraying = sprayAt >= 0;
	const spray = Math.max(0, sprayAt);
	const fadeIn = isLooping ? smoothstep(spray / SPRAY.loopFadeIn) : 1;
	values.sprayScale.set(SPRAY.startScale + SPRAY.growth * Math.sqrt(spray));
	// The crest sits where the wave sits (sunk, and heaving in the loop).
	values.sprayY.set(toPercent(-SPRAY.rise * spray + SPRAY.fall * spray ** 2 + (isLooping ? print.waveSink + loop.waveY : 0)));
	values.sprayX.set(toPercent(isLooping ? loop.waveX : 0));
	values.sprayOpacity.set(isSpraying ? fadeIn * (1 - smoothstep((spray - SPRAY.fadeFrom) / (1 - SPRAY.fadeFrom))) : 0);

	values.sunRing.set(print.sunRing);
	values.sealScale.set(print.sealScale);
	values.sealOpacity.set(print.sealOpacity);
}

function toPercent(canvasUnits: number): string {
	return `${(canvasUnits / VIEW_SIZE) * 100}%`;
}

/** Unit vector along the blade (pommel → tip) and across it (toward the black half), in canvas coordinates. */
export function getAlongBlade(katanaRotation: number): [number, number] {
	const radians = (katanaRotation * Math.PI) / 180;
	return [Math.cos(radians), Math.sin(radians)];
}

export function getCutAxis(katanaRotation: number): [number, number] {
	return getAlongBlade(katanaRotation + 90);
}

function applyGlint(values: EntenIconValues, art: EntenArt, glint: number, scale: number): void {
	if (glint === NO_GLINT || glint < 0) {
		values.glintOpacity.set(0);
		return;
	}
	const along = GLINT_PATH.from + GLINT_PATH.span * (GLINT_PATH.overshoot + GLINT_PATH.overshootSpan * glint);
	const [pommelX, pommelY] = art.pommel;
	const [tipX, tipY] = art.tip;
	values.glintX.set(pommelX + (tipX - pommelX) * along);
	values.glintY.set(pommelY + (tipY - pommelY) * along);
	values.glintScale.set(scale);
	values.glintOpacity.set(Math.sqrt(Math.sin(Math.PI * glint)));
}

function applyRings(values: EntenIconValues, click: ClickView): void {
	const anyVisible = click.rings.some((ring) => ring.opacity > MIN_RING_OPACITY);
	values.ringsDisplay.set(anyVisible ? "inline" : "none");
	if (!anyVisible) return;

	click.rings.forEach((ring, index) => {
		const target = values.rings[index];
		if (!target) return;
		target.radius.set(ring.radius);
		target.width.set(ring.width);
		target.opacity.set(ring.opacity > MIN_RING_OPACITY ? ring.opacity : 0);
		target.rotation.set(ring.rotation);
	});
}

function applyDrops(values: EntenIconValues, art: EntenArt, click: ClickView): void {
	const anyVisible = click.drops.some((drop) => drop.opacity > 0);
	values.dropsDisplay.set(anyVisible ? "inline" : "none");
	if (!anyVisible) return;

	click.drops.forEach((drop, index) => {
		const target = values.drops[index];
		if (!target) return;
		const isVisible = drop.opacity > 0 && drop.radius > MIN_DROP_RADIUS;
		target.cx.set(art.center[0] + drop.x);
		target.cy.set(art.center[1] + drop.y);
		target.radius.set(isVisible ? drop.radius : 0);
		target.opacity.set(isVisible ? drop.opacity : 0);
	});
}
