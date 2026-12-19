import { clamp, lerp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";

/** The part of the swim state the drawing reads. `KoiSim` carries these fields, so the sim itself is passed in. */
export type KoiWave = {
	/** Tail-root amplitude, in drawing units. */
	amp: number;
	/** Tail-beat phase, radians. */
	phase: number;
	/** C-shaped bend into a turn, -1 to 1. Positive curls toward the koi's right (+y). */
	bend: number;
	/** Pectoral fan, 0 tucked to 1 spread, for the right (+y) and left fin. */
	pecR: number;
	pecL: number;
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

const NOSE = 50;
const BODY = 86;
/** Body wavelengths along the length: just over one wave from nose to tail tip, the carangiform look. */
const WAVE_LEN = 0.75;
/** Envelope exponent: the head barely moves and the wave grows toward the tail. */
const STIFFNESS = 1.7;
/** Tail-root sideways shift at full bend, in units. */
const BEND_UNITS = 15;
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
const DORSAL_LAG = 0.8;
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
/** Behind this x the spine is tail fin, not muscle. It trails the beat more the further back it goes, like a flexible fin does. */
const FIN_FROM = -36;
const FIN_LAG = 0.01;
const lat = new Float64Array(SAMPLES);
const slope = new Float64Array(SAMPLES);

/** Sideways offset of the spine at body x. Pure, so lag reads (fins, tail) just ask for an older phase. */
export function lateral(wave: KoiWave, x: number, lag = 0): number {
	const s = clamp((NOSE - x) / BODY, 0, 1);
	// How far past the tail root, in body lengths. Out there the sweep grows in a straight line and the wave travels slower,
	// because a curve as tight as the body's would fold the wide tail lobes over themselves.
	const fin = Math.max(0, (NOSE - x) / BODY - 1);
	const envelope = 0.05 + 0.95 * s ** STIFFNESS + fin * 0.7;
	const travel = (2 * Math.PI * (s + fin * 0.5) * (BODY / KOI_LENGTH)) / WAVE_LEN;
	return wave.amp * envelope * Math.sin(wave.phase - lag - travel) + wave.bend * BEND_UNITS * (s * s + fin * 1.3);
}

function sample(wave: KoiWave): void {
	for (let i = 0; i < SAMPLES; i++) {
		const x = SAMPLE_FROM - i * SAMPLE_STEP;
		lat[i] = lateral(wave, x, Math.max(0, FIN_FROM - x) * FIN_LAG);
	}
	for (let i = 0; i < SAMPLES; i++)
		slope[i] = ((lat[Math.max(0, i - 1)] ?? 0) - (lat[Math.min(SAMPLES - 1, i + 1)] ?? 0)) / (SAMPLE_STEP * (i === 0 || i === SAMPLES - 1 ? 1 : 2));
}

/** Writes the bent position of body point (x, y) into `out`. y is measured along the local normal of the spine. */
function bendPoint(x: number, y: number, out: { x: number; y: number }): void {
	const f = clamp((SAMPLE_FROM - x) / SAMPLE_STEP, 0, SAMPLES - 1.001);
	const i = Math.floor(f);
	const t = f - i;
	const l = (lat[i] ?? 0) * (1 - t) + (lat[i + 1] ?? 0) * t;
	const m = (slope[i] ?? 0) * (1 - t) + (slope[i + 1] ?? 0) * t;
	const c = 1 / Math.sqrt(1 + m * m);
	out.x = x - y * m * c;
	out.y = l + y * c;
}

function angleAt(x: number): number {
	const i = Math.round(clamp((SAMPLE_FROM - x) / SAMPLE_STEP, 0, SAMPLES - 1));
	return Math.atan(slope[i] ?? 0) * DEG;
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

function pinned(x: number, y: number, extra: number): string {
	bendPoint(x, y, p);
	return `translate(${n1(p.x)} ${n1(p.y)}) rotate(${n1(angleAt(x) + extra)})`;
}

/**
 * Bend the koi for one frame: sample the spine once, then push every outline, patch and fin root through it.
 *
 * Why sample once: about 700 points move per koi per frame, and each one reads two cached arrays instead of calling `sin`.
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
	// The dorsal leans away from the sweep, a little late. The tail fin opens through the middle of a beat and closes at its ends.
	const lean = Math.sin(wave.phase - DORSAL_LAG) * 0.55 + wave.bend * 0.45;
	const spread = 0.78 + 0.22 * Math.cos(wave.phase - 1.2) ** 2;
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
		fins: [pinned(25, 9.6, pecR), pinned(25, -9.6, pecL), pinned(-7, 8.4, -pel), pinned(-7, -8.4, pel)],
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
