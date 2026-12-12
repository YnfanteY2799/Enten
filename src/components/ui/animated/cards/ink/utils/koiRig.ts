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
	/** Centre line, for the gloss along the back. */
	spine: string;
	dorsal: string;
	tail: string;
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

/** Half-widths along the body, nose to tail root. Same silhouette as the old two-piece body. */
const STATIONS: ReadonlyArray<[number, number]> = [
	[46, 6.2],
	[37, 10.6],
	[25, 12.8],
	[13, 12.6],
	[0, 10.3],
	[-12, 7.6],
	[-24, 5],
	[-36, 2.7],
];
const OUTLINE: ReadonlyArray<[number, number]> = [
	[NOSE, 0],
	...STATIONS.map(([x, w]): [number, number] => [x, -w]),
	...[...STATIONS].reverse().map(([x, w]): [number, number] => [x, w]),
];
const DORSAL: ReadonlyArray<[number, number]> = [16, 8, 0, -8, -16, -24].map((x, i, all) => [x, 1.5 * Math.sin((Math.PI * (i + 0.5)) / all.length)]);
const SPINE_GLOSS = [44, 34, 24, 14, 4, -6, -16, -26];

/** Spine samples every 4 units from x 54 back to x -58, so the tail fin root and lag reads have room. */
const SAMPLE_FROM = 54;
const SAMPLE_STEP = 4;
const SAMPLES = 29;
const lat = new Float64Array(SAMPLES);
const slope = new Float64Array(SAMPLES);

/** Sideways offset of the spine at body x. Pure, so lag reads (fins, tail) just ask for an older phase. */
export function lateral(wave: KoiWave, x: number, lag = 0): number {
	const s = clamp((NOSE - x) / BODY, 0, 1.3);
	const envelope = 0.05 + 0.95 * s ** STIFFNESS;
	return wave.amp * envelope * Math.sin(wave.phase - lag - (2 * Math.PI * s * (BODY / KOI_LENGTH)) / WAVE_LEN) + wave.bend * BEND_UNITS * s * s;
}

function sample(wave: KoiWave): void {
	for (let i = 0; i < SAMPLES; i++) lat[i] = lateral(wave, SAMPLE_FROM - i * SAMPLE_STEP);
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

function bendPath({ ops, pts }: ParsedPath): string {
	let d = "";
	let k = 0;
	for (const [op, count] of ops) {
		d += op;
		for (let j = 0; j < count; j++, k += 2) {
			bendPoint(pts[k] ?? 0, pts[k + 1] ?? 0, p);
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
 * Why sample once: about 300 points move per koi per frame, and each one reads two cached arrays instead of calling `sin`.
 * Trap: the sample arrays are module scratch, so build one frame fully before starting the next koi. That is what `KoiBody` does.
 *
 * @example
 * ```ts
 * const frame = buildKoiFrame(sim, patches.map((patch) => parsePath(patch.d)));
 * ```
 */
export function buildKoiFrame(wave: KoiWave, patches: ReadonlyArray<ParsedPath>): KoiFrame {
	sample(wave);
	// The tail fin swings off a later point of the wave, so it lags the body like a flexible fin does.
	const tailSlope = (lateral(wave, -40, 0.7) - lateral(wave, -48, 0.7)) / 8;
	// Spread: the right fin turns clockwise to fold, so it opens with a negative angle. The left fin mirrors it.
	const pecR = -(8 + 52 * wave.pecR);
	const pecL = 8 + 52 * wave.pecL;
	const pel = 4 + 30 * wave.pel;
	const dorsal = DORSAL.map(([x, w]): [number, number] => [x, w + lateral(wave, x, 0.45) - lateral(wave, x)]);
	const dorsalBack = [...DORSAL].reverse().map(([x, w]): [number, number] => [x, -w + lateral(wave, x, 0.45) - lateral(wave, x)]);
	return {
		outline: smoothClosed(OUTLINE),
		patches: patches.map(bendPath),
		spine: SPINE_GLOSS.map((x, i) => {
			bendPoint(x, 0, p);
			return `${i === 0 ? "M" : "L"}${n1(p.x)},${n1(p.y)}`;
		}).join(""),
		dorsal: smoothClosed([...dorsal, ...dorsalBack]),
		tail: (() => {
			bendPoint(-36, 0, p);
			return `translate(${n1(p.x)} ${n1(p.y)}) rotate(${n1(Math.atan(tailSlope) * DEG * 1.15)})`;
		})(),
		head: pinned(36, 0, 0),
		fins: [pinned(30, 9.5, pecR), pinned(30, -9.5, pecL), pinned(-8, 8, -pel), pinned(-8, -8, pel)],
	};
}

/** Radians to degrees, for the wrapper rotation. */
export const toDeg = (rad: number): number => rad * DEG;

export type KoiPatch = { d: string; fill: string };

type SpotRange = [number, number];

/**
 * A closed, softly lumpy outline: Catmull-Rom through jittered points, written as cubic beziers.
 * Hand-inked patches never repeat, which is the whole charm of a koi.
 */
export function blobPath(rng: () => number, cx: number, cy: number, rx: number, ry: number, jitter = 0.22): string {
	const count = 8;
	const points = Array.from({ length: count }, (_, index) => {
		const angle = (index / count) * Math.PI * 2 + lerp(-0.12, 0.12, rng());
		const radius = 1 + lerp(-jitter, jitter, rng());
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
