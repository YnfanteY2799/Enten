import { clamp, lerp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";

/** The part of the swim state the drawing reads. `KoiSim` carries these fields, so the sim itself is passed in. */
export type KoiWave = {
	/** Sideways reach of the tail tip, in drawing units. */
	amp: number;
	/** Tail-beat phase, radians. */
	phase: number;
	/** How hard the spine is curled at `CURVE_NODES` points, nose to tail tip, in radians per drawing unit. Positive curls toward the koi's right (+y). */
	curve: Float64Array;
	/** Pectoral fan, 0 tucked to 1 spread, for the right (+y) and left fin. */
	pecR: number;
	pecL: number;
	/** How far each pectoral is dipped, 0 flat to 1. A dipped fin looks shorter from above. */
	dipR: number;
	dipL: number;
	/** Pelvic fan, 0 to 1. */
	pel: number;
};

/** A parsed path: the command letters with how many points each takes, and the points flat as x, y pairs. */
export type ParsedPath = { ops: Array<[string, number]>; pts: Array<number> };

/** Every string the drawing writes on a frame. `KoiBody` copies these into `d` and `transform` attributes. */
export type KoiFrame = {
	outline: string;
	patches: Array<string>;
	/** Rows of scale edges from the shoulder to the tail root. */
	scales: string;
	/** Tapered wet highlight along the back. */
	gloss: string;
	dorsal: string;
	/** Where the dorsal fin meets the back. */
	dorsalBase: string;
	tail: string;
	tailRays: string;
	head: string;
	/** Right pectoral, left pectoral, right pelvic, left pelvic. */
	fins: [string, string, string, string];
};

/** Where the koi is drawn: facing +x, nose at x 50, tail root at x -36. */
export const KOI_VIEW = { x: -74, y: -34, w: 148, h: 68 } as const;

/** Nose to the tip of the tail fin, in drawing units. Speeds and sizes in the sim are in body lengths of this. */
export const KOI_LENGTH = 120;

/** The tip of the snout, in drawing units ahead of the koi's middle. */
export const NOSE = 50;
/** Body wavelengths along the length: about one wave from nose to tail tip. */
const WAVE_LEN = 0.95;
/** Points along the body that carry the turn. See `KoiWave.curve`. */
export const CURVE_NODES = 8;
const DEG = 180 / Math.PI;

/** Half-widths along the body, nose to tail root: a blunt snout, the widest point just behind the gills, then one long taper that ends as a wedge inside the tail fin. */
const STATIONS: ReadonlyArray<[number, number]> = [
	[49.2, 3.4],
	[46.5, 6],
	[41, 8.4],
	[33, 10.2],
	[24, 11.7],
	[14, 12.5],
	[3, 12],
	[-8, 10.2],
	[-18, 7.7],
	[-28, 5.1],
	[-37, 3.5],
	[-43, 2.4],
	[-47, 0.9],
];
const OUTLINE: ReadonlyArray<[number, number]> = [
	[NOSE, 0],
	...STATIONS.map(([x, w]): [number, number] => [x, -w]),
	...[...STATIONS].reverse().map(([x, w]): [number, number] => [x, w]),
];
/** Body x and fin height. Seen from above the dorsal is a sliver that leans to one side, tallest at its front ray. */
const DORSAL: ReadonlyArray<[number, number]> = [
	[16, 0.8],
	[11, 5],
	[4, 4.7],
	[-4, 3.8],
	[-12, 2.9],
	[-19, 1.6],
];
/** Body x and half-width of the highlight. */
const GLOSS: ReadonlyArray<[number, number]> = [
	[42, 0.8],
	[34, 2.2],
	[22, 2.9],
	[8, 2.5],
	[-6, 1.8],
	[-20, 1],
	[-30, 0.4],
];
/** The forked tail fin, in body space, so it bends with the spine instead of swinging like a paddle. */
const TAIL = parsePath(
	"M-33,-3.4 C-40,-3.6 -47,-8 -55,-12.2 C-61,-15.2 -67,-16.6 -72,-16 C-71,-12 -67,-8.6 -63.5,-5.6 C-61,-3.4 -59.5,-1.6 -59,0 C-59.5,1.6 -61,3.4 -63.5,5.6 C-67,8.6 -71,12 -72,16 C-67,16.6 -61,15.2 -55,12.2 C-47,8 -40,3.6 -33,3.4 Z",
);
const TAIL_RAYS = parsePath(
	[
		[14.6, -69.5],
		[12, -69],
		[8.8, -66],
		[5.6, -62.5],
		[2.2, -59],
	]
		.flatMap(([y = 0, x = 0]) => [-1, 1].map((side) => `M-43,${side * y * 0.2} Q-50,${side * y * 0.38} ${x},${side * y}`))
		.join(" "),
);

/** Half-width of the body at x, straight between stations. */
function halfWidth(x: number): number {
	for (let i = 1; i < STATIONS.length; i++) {
		const [x0, w0] = STATIONS[i - 1] ?? [0, 0];
		const [x1, w1] = STATIONS[i] ?? [0, 0];
		if (x >= x1) return lerp(w1, w0, clamp((x - x1) / (x0 - x1), 0, 1));
	}
	return 0;
}

const SCALE_STEP = 3.3;
const SCALE_ROWS = 7;

/**
 * Rows of overlapping scales, every other row shifted by half a scale, each free edge pointing at the tail.
 * Why across the local width: the scales shrink toward the tail root like they do on a fish, and never slide off the flank.
 */
function scaleRows(): ParsedPath {
	let d = "";
	for (let x = 25, row = 0; x > -36; x -= SCALE_STEP, row++) {
		const w = halfWidth(x);
		const count = SCALE_ROWS - (row % 2);
		const at = (k: number): string => (((2 * k - count) / SCALE_ROWS) * w).toFixed(2);
		d += `M${x},${at(0)}`;
		for (let k = 0; k < count; k++) d += ` Q${(x - SCALE_STEP * 1.7).toFixed(2)},${at(k + 0.5)} ${x.toFixed(2)},${at(k + 1)}`;
	}
	return parsePath(d);
}
const SCALES = scaleRows();

/** Spine samples every 4 units from x 54 back to x -74, the tip of the tail fin. */
const SAMPLE_FROM = 54;
const SAMPLE_STEP = 4;
const SAMPLES = 33;
/** The sample at x 2, the middle of the koi. The sim moves and turns this point, so the spine is built outward from it. */
const ANCHOR = 13;
/** Samples up to this one (x 30) are skull. They share one angle, because a head does not bend. */
const SKULL = 6;
/** Behind this x the spine is tail fin, not muscle. It trails the beat more the further back it goes, like a flexible fin does. */
const FIN_FROM = -36;
const FIN_LAG = 0.01;
/** Wave phase at the tail tip, and at the dorsal. Fins react to the sweep where they sit. */
const TIP_PHASE = (2 * Math.PI) / WAVE_LEN + 0.36;
const DORSAL_PHASE = (2 * Math.PI * 0.42) / WAVE_LEN;
/** A tail reach that counts as a full stroke, in units. */
const FULL_STROKE = 12;

const angle = new Float64Array(SAMPLES);
const spineX = new Float64Array(SAMPLES);
const spineY = new Float64Array(SAMPLES);
const cosA = new Float64Array(SAMPLES);
const sinA = new Float64Array(SAMPLES);

/**
 * Sideways offset of the swimming wave at body x, on a straight spine.
 *
 * Why this envelope: it is the one measured on carp. The snout sways a little, the shoulders stay almost still, and the reach grows
 * toward the tail. A wave that is strong at mid-body reads as an eel.
 */
function waveAt(wave: KoiWave, x: number): number {
	const s = (NOSE - x) / KOI_LENGTH;
	const reach = 0.2 - 0.8 * s + 1.6 * s * s;
	const lag = Math.max(0, FIN_FROM - x) * FIN_LAG;
	return wave.amp * reach * Math.sin(wave.phase - lag - (2 * Math.PI * s) / WAVE_LEN);
}

/** The turn's curl at a sample, read between the nodes of `KoiWave.curve`. */
function curlAt(wave: KoiWave, index: number): number {
	const f = clamp((index / (SAMPLES - 1)) * (CURVE_NODES - 1), 0, CURVE_NODES - 1.001);
	const i = Math.floor(f);
	return lerp(wave.curve[i] ?? 0, wave.curve[i + 1] ?? 0, f - i);
}

/**
 * Lay the spine out for one frame: its angle at each sample (the turn plus the swimming wave), then its points, walked out from the anchor.
 * Why walk it: every step has the same length, so a hard curl bends the koi and never stretches it.
 */
function sample(wave: KoiWave): void {
	let turn = 0;
	for (let i = ANCHOR; i < SAMPLES; i++) {
		angle[i] = turn;
		turn -= curlAt(wave, i + 0.5) * SAMPLE_STEP;
	}
	turn = 0;
	for (let i = ANCHOR - 1; i >= 0; i--) {
		turn += curlAt(wave, i + 0.5) * SAMPLE_STEP;
		angle[i] = turn;
	}
	for (let i = SKULL; i < SAMPLES; i++) {
		const x = SAMPLE_FROM - i * SAMPLE_STEP;
		angle[i] = (angle[i] ?? 0) + Math.atan((waveAt(wave, x + 2) - waveAt(wave, x - 2)) / 4);
	}
	for (let i = 0; i < SKULL; i++) angle[i] = angle[SKULL] ?? 0;
	for (let i = 0; i < SAMPLES; i++) {
		cosA[i] = Math.cos(angle[i] ?? 0);
		sinA[i] = Math.sin(angle[i] ?? 0);
	}
	const anchorX = SAMPLE_FROM - ANCHOR * SAMPLE_STEP;
	spineX[ANCHOR] = anchorX;
	spineY[ANCHOR] = waveAt(wave, anchorX);
	const half = SAMPLE_STEP / 2;
	for (let i = ANCHOR + 1; i < SAMPLES; i++) {
		spineX[i] = (spineX[i - 1] ?? 0) - half * ((cosA[i - 1] ?? 1) + (cosA[i] ?? 1));
		spineY[i] = (spineY[i - 1] ?? 0) - half * ((sinA[i - 1] ?? 0) + (sinA[i] ?? 0));
	}
	for (let i = ANCHOR - 1; i >= 0; i--) {
		spineX[i] = (spineX[i + 1] ?? 0) + half * ((cosA[i + 1] ?? 1) + (cosA[i] ?? 1));
		spineY[i] = (spineY[i + 1] ?? 0) + half * ((sinA[i + 1] ?? 0) + (sinA[i] ?? 0));
	}
}

/** Writes the bent position of body point (x, y) into `out`. y is measured along the local normal of the spine. */
function bendPoint(x: number, y: number, out: { x: number; y: number }): void {
	const f = clamp((SAMPLE_FROM - x) / SAMPLE_STEP, 0, SAMPLES - 1.001);
	const i = Math.floor(f);
	const t = f - i;
	const u = 1 - t;
	out.x = (spineX[i] ?? 0) * u + (spineX[i + 1] ?? 0) * t - y * ((sinA[i] ?? 0) * u + (sinA[i + 1] ?? 0) * t);
	out.y = (spineY[i] ?? 0) * u + (spineY[i + 1] ?? 0) * t + y * ((cosA[i] ?? 1) * u + (cosA[i + 1] ?? 1) * t);
}

function angleAt(x: number): number {
	const i = Math.round(clamp((SAMPLE_FROM - x) / SAMPLE_STEP, 0, SAMPLES - 1));
	return (angle[i] ?? 0) * DEG;
}

const n1 = (v: number): string => v.toFixed(1);
const p = { x: 0, y: 0 };

/** Closed Catmull-Rom through bent points, as cubic beziers. */
function smoothClosed(points: ReadonlyArray<[number, number]>): string {
	const bent = points.map(([x, y]) => {
		bendPoint(x, y, p);
		return [p.x, p.y] as const;
	});
	const count = bent.length;
	const at = (i: number): readonly [number, number] => bent[(i + count) % count] ?? [0, 0];
	let d = `M${n1(at(0)[0])},${n1(at(0)[1])}`;
	for (let i = 0; i < count; i++) {
		const [ax, ay] = at(i - 1);
		const [bx, by] = at(i);
		const [cx, cy] = at(i + 1);
		const [ex, ey] = at(i + 2);
		d += `C${n1(bx + (cx - ax) / 6)},${n1(by + (cy - ay) / 6)} ${n1(cx - (ex - bx) / 6)},${n1(cy - (ey - by) / 6)} ${n1(cx)},${n1(cy)}`;
	}
	return `${d}Z`;
}

/** A half-width profile as a closed ring around the spine. */
function mirrored(profile: ReadonlyArray<[number, number]>): Array<[number, number]> {
	return [...profile, ...[...profile].reverse().map(([x, w]): [number, number] => [x, -w])];
}

/** Parse an absolute M/L/C/Q/Z path once, so its points can be bent every frame without re-reading the string. */
export function parsePath(d: string): ParsedPath {
	const ops: Array<[string, number]> = [];
	const pts: Array<number> = [];
	for (const [, op, args] of d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) {
		const nums = (args ?? "").match(/-?\d*\.?\d+(?:e-?\d+)?/g)?.map(Number) ?? [];
		ops.push([op ?? "Z", nums.length / 2]);
		pts.push(...nums);
	}
	return { ops, pts };
}

function bendPath({ ops, pts }: ParsedPath, spread = 1): string {
	let d = "";
	let k = 0;
	for (const [op, count] of ops) {
		d += op;
		for (let j = 0; j < count; j++, k += 2) {
			bendPoint(pts[k] ?? 0, (pts[k + 1] ?? 0) * spread, p);
			d += `${j === 0 ? "" : " "}${n1(p.x)},${n1(p.y)}`;
		}
	}
	return d;
}

/** A part pinned to the body at (x, y), turned by `extra` degrees. `span` shortens it sideways, for a fin that dips. */
function pinned(x: number, y: number, extra: number, span = 1): string {
	bendPoint(x, y, p);
	const turn = `translate(${n1(p.x)} ${n1(p.y)}) rotate(${n1(angleAt(x) + extra)})`;
	return span === 1 ? turn : `${turn} scale(1 ${span.toFixed(3)})`;
}

/**
 * Bend the koi for one frame: sample the spine once, then push every outline, patch and fin root through it.
 *
 * Why sample once: about 700 points move per koi per frame, and each one reads cached arrays instead of calling `sin`.
 * Trap: the sample arrays are module scratch, so build one frame fully before starting the next koi. That is what `KoiBody` does.
 *
 * @example
 * ```ts
 * const frame = buildKoiFrame(sim, patches.map((patch) => parsePath(patch.d)));
 * ```
 */
export function buildKoiFrame(wave: KoiWave, patches: ReadonlyArray<ParsedPath>): KoiFrame {
	sample(wave);
	// Spread: the right fin turns clockwise to fold, so it opens with a negative angle. The left fin mirrors it.
	const pecR = -(4 + 50 * wave.pecR);
	const pecL = 4 + 50 * wave.pecL;
	const pel = 4 + 30 * wave.pel;
	// The dorsal leans away from the sweep, a little late, and off the inside of a turn. The tail fin opens through the middle of a beat
	// and closes at its ends. Both follow the size of the stroke, so a gliding koi holds its fins still.
	const stroke = Math.min(1, wave.amp / FULL_STROKE);
	const lean = -0.6 * stroke * Math.cos(wave.phase - DORSAL_PHASE - 0.5) - clamp((wave.curve[3] ?? 0) * 30, -0.4, 0.4);
	const spread = 0.86 + 0.14 * stroke * Math.cos(2 * (wave.phase - TIP_PHASE));
	return {
		outline: smoothClosed(OUTLINE),
		patches: patches.map((patch) => bendPath(patch)),
		scales: bendPath(SCALES),
		gloss: smoothClosed(mirrored(GLOSS)),
		dorsal: smoothClosed([
			...DORSAL.map(([x]): [number, number] => [x, 0.35]),
			...[...DORSAL].reverse().map(([x, h]): [number, number] => [x - h * 1.1, lean * h - 0.35]),
		]),
		dorsalBase: DORSAL.map(([x], i) => {
			bendPoint(x, 0, p);
			return `${i === 0 ? "M" : "L"}${n1(p.x)},${n1(p.y)}`;
		}).join(""),
		tail: bendPath(TAIL, spread),
		tailRays: bendPath(TAIL_RAYS, spread),
		head: pinned(36, 0, 0),
		fins: [pinned(25, 9.6, pecR, 1 - 0.3 * wave.dipR), pinned(25, -9.6, pecL, 1 - 0.3 * wave.dipL), pinned(-7, 8.4, -pel), pinned(-7, -8.4, pel)],
	};
}

/** Radians to degrees, for the wrapper rotation. */
export const toDeg = (rad: number): number => rad * DEG;

export type KoiPatch = { d: string; fill: string };

type SpotRange = [number, number];

/** Points around a patch. Enough for bays and headlands, few enough to bend every frame. */
const BLOB_POINTS = 11;

/**
 * A closed patch with an uneven shoreline: Catmull-Rom through jittered points, written as cubic beziers.
 *
 * Why two waves under the jitter: pure noise on an ellipse reads as a wobbly oval. The waves give each patch a few broad lobes and bays,
 * the way colour really breaks up on a koi, and the noise roughens them.
 */
export function blobPath(rng: () => number, cx: number, cy: number, rx: number, ry: number, jitter = 0.22): string {
	const count = BLOB_POINTS;
	const phase2 = rng() * Math.PI * 2;
	const phase3 = rng() * Math.PI * 2;
	const points = Array.from({ length: count }, (_, index) => {
		const angle = (index / count) * Math.PI * 2 + lerp(-0.1, 0.1, rng());
		const lobes = 0.55 * Math.sin(2 * angle + phase2) + 0.6 * Math.sin(3 * angle + phase3);
		const radius = 1 + jitter * (lobes + lerp(-0.55, 0.55, rng()));
		return {
			x: cx + rx * radius * Math.cos(angle),
			y: cy + ry * radius * Math.sin(angle),
		};
	});
	const at = (index: number): { x: number; y: number } => points[((index % count) + count) % count] as { x: number; y: number };
	const fixed = (value: number): string => value.toFixed(2);
	let path = `M${fixed(at(0).x)},${fixed(at(0).y)}`;
	for (let index = 0; index < count; index++) {
		const p0 = at(index - 1);
		const p1 = at(index);
		const p2 = at(index + 1);
		const p3 = at(index + 2);
		path += ` C${fixed(p1.x + (p2.x - p0.x) / 6)},${fixed(p1.y + (p2.y - p0.y) / 6)} ${fixed(p2.x - (p3.x - p1.x) / 6)},${fixed(p2.y - (p3.y - p1.y) / 6)} ${fixed(p2.x)},${fixed(p2.y)}`;
	}
	return `${path} Z`;
}

/** Evenly spaced patches along the back, each nudged so no two koi share a pattern. */
export function spots(rng: () => number, count: number, from: number, to: number, rx: SpotRange, ry: SpotRange, fill: string, yJitter = 3): Array<KoiPatch> {
	const step = (from - to) / count;
	return Array.from({ length: count }, (_, index) => ({
		d: blobPath(
			rng,
			from - step * (index + 0.5) + lerp(-step * 0.18, step * 0.18, rng()),
			lerp(-yJitter, yJitter, rng()),
			lerp(rx[0], rx[1], rng()),
			lerp(ry[0], ry[1], rng()),
		),
		fill,
	}));
}

/** The cheeks and flanks of an asagi carry orange in a mirrored pair. */
export function pairs(rng: () => number, xs: ReadonlyArray<number>, y: number, rx: number, ry: number, fill: string): Array<KoiPatch> {
	return xs.flatMap((x) => [-1, 1].map((side) => ({ d: blobPath(rng, x, side * y, rx, ry, 0.12), fill })));
}
