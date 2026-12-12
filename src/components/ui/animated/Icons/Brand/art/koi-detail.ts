import { joinPaths, normalAt, range, strokeOutline, taper, toPath, type Point } from "./geometry.ts";
import { createLoopNoise, densify, FINE_EDGE, roughen } from "./noise.ts";

/**
 * What makes the two yin-yang fish read as koi (carp): barbels at the mouth, a long pectoral fin behind the gill, a
 * dorsal fin along the back, scale hints, and the colours of the breed on the bodies: kohaku patches (white on red) on
 * the red koi, showa patches (white and vermilion on sumi) on the black one.
 *
 * Everything is described for the black koi in the koi's own frame (centre (0, 0), head up, facing +x, back on the outer
 * rim) and the red koi is the point mirror of it, like the rest of the art. Fractions are of the disc radius `R`.
 */

export type FinArt = { outline: string; rays: string };

export type KoiDetail = {
	/** The black koi's barbels (filled tapered strokes at its mouth). The red koi's are these turned 180° about the centre. */
	barbels: string;
	/** The black koi's pectoral fin, laid over the body behind the gill (clip to its half). Red: turned 180°. */
	pectoral: FinArt;
	/** The black koi's dorsal fin along the back, outside the rim (drawn with the tail fins). Red: turned 180°. */
	dorsal: FinArt;
	/** One scale of the scale pattern is this wide (canvas units); the pattern tile is twice as wide and as high. */
	scaleSize: number;
	/** Pigment patches: white on the red koi, white and vermilion on the black koi. */
	patches: { redWhite: string; blackWhite: string; blackRed: string };
};

export type DetailSpec = { radius: number; simple: boolean; seed: number };

/**
 * A pigment patch on the black koi's body, described by where it sits down the body: from `y0` to `y1` (fractions of R,
 * y down), spanning `from`…`to` of the way across the body at that height (0 = the outer back, 1 = the belly, the S edge).
 */
type Patch = { y0: number; y1: number; from: number; to: number };

/** Showa on the black koi: a cream shoulder and flank patch, a vermilion saddle and a vermilion mark near the tail. */
const BLACK_WHITE: ReadonlyArray<Patch> = [
	{ y0: -0.72, y1: -0.44, from: 0.05, to: 0.34 },
	{ y0: 0.2, y1: 0.52, from: 0.15, to: 0.5 },
];
const BLACK_RED: ReadonlyArray<Patch> = [{ y0: 0.64, y1: 0.8, from: 0.2, to: 0.72 }];
/** Kohaku on the red koi (positions on the black koi's frame, then turned): a shoulder patch and a broad flank patch. */
const RED_WHITE: ReadonlyArray<Patch> = [
	{ y0: -0.72, y1: -0.46, from: 0.05, to: 0.45 },
	{ y0: 0.02, y1: 0.5, from: 0.08, to: 0.72 },
];
/** Fewer, bigger patches for the glyph (16–64 px). */
const GLYPH_BLACK_WHITE: ReadonlyArray<Patch> = [{ y0: -0.1, y1: 0.5, from: 0.1, to: 0.7 }];
const GLYPH_RED_WHITE: ReadonlyArray<Patch> = [
	{ y0: -0.5, y1: -0.08, from: 0.05, to: 0.7 },
	{ y0: 0.2, y1: 0.66, from: 0.1, to: 0.9 },
];

/** Where the black body lies at height `y`: its outer edge and its S-curve edge (x, fractions of R). */
function bodySpan(y: number): [outer: number, inner: number] {
	const outer = -Math.sqrt(Math.max(0, 1 - y * y));
	const lobe = Math.sqrt(Math.max(0, 0.25 - (y < 0 ? (y + 0.5) ** 2 : (y - 0.5) ** 2)));
	return [outer, y < 0 ? lobe : -lobe];
}

function bezier(from: Point, control: Point, to: Point, steps: number): Array<Point> {
	return range(0, 1, steps).map((t): Point => {
		const u = 1 - t;
		return [u * u * from[0] + 2 * u * t * control[0] + t * t * to[0], u * u * from[1] + 2 * u * t * control[1] + t * t * to[1]];
	});
}

const scale = (points: ReadonlyArray<Point>, R: number): Array<Point> => points.map(([x, y]) => [x * R, y * R]);

/** A patch as a closed outline whose edges wander (the soft but definite edge of a koi's pigment), optionally turned 180°. */
function patchPath(patch: Patch, R: number, seed: number, turned: boolean): string {
	const noiseA = createLoopNoise(seed, 6);
	const noiseB = createLoopNoise(seed + 5, 6);
	const steps = 28;
	const side = (pick: "from" | "to", noise: (t: number) => number): Array<Point> =>
		range(0, 1, steps).map((t): Point => {
			const y = patch.y0 + (patch.y1 - patch.y0) * t;
			const [outer, inner] = bodySpan(y);
			const mid = (patch.from + patch.to) / 2;
			const halfSpread = ((patch.to - patch.from) / 2) * Math.sin(Math.PI * t) ** 0.55;
			const wander = 0.09 * noise(t);
			const f = mid + (pick === "from" ? -halfSpread : halfSpread) + wander;
			const x = outer + (inner - outer) * Math.min(1, Math.max(0, f));
			return turned ? [-x * R, -y * R] : [x * R, y * R];
		});
	return toPath(roughen([...side("from", noiseA), ...side("to", noiseB).reverse()], seed + 9, FINE_EDGE));
}

function barbel(base: Point, control: Point, tip: Point, R: number, half: number): string {
	const points = scale(bezier(base, control, tip, 14), R);
	return toPath(strokeOutline(points, taper(points.length, half, { rise: 0.08, fall: 0.85, min: 0.35, power: 1.1 })));
}

/**
 * The pectoral fin: a long leaf that leaves the body just behind the gill and streams back along the belly toward the
 * tail, its trailing edge scalloped between the rays.
 */
function createPectoral(R: number, simple: boolean): FinArt {
	const spine = scale(bezier([-0.2, -0.3], [-0.5, -0.3], [-0.62, 0.12], 24), R);
	const width = R * (simple ? 0.14 : 0.11);
	const lead: Array<Point> = [];
	const trail: Array<Point> = [];
	const rays: Array<string> = [];
	const rayCount = simple ? 0 : 6;
	spine.forEach(([x, y], i) => {
		const u = i / (spine.length - 1);
		const [nx, ny] = normalAt(spine, i);
		const swell = Math.sin(Math.PI * Math.min(1, u ** 0.7)) ** 1.1;
		const scallop = 1 + 0.14 * Math.sin(u * Math.PI * 2 * 5) * u;
		lead.push([x - nx * width * swell * 0.22, y - ny * width * swell * 0.22]);
		trail.push([x + nx * width * swell * 1.1 * scallop, y + ny * width * swell * 1.1 * scallop]);
	});
	const base = spine[0] ?? [0, 0];
	for (let k = 1; k <= rayCount; k++) {
		const i = Math.round((k / (rayCount + 1)) * (trail.length - 2)) + 1;
		const edge = trail[i] ?? base;
		const middle: Point = [base[0] * 0.3 + edge[0] * 0.7, base[1] * 0.3 + edge[1] * 0.7];
		rays.push(toPath(strokeOutline([base, middle, edge], [0.3, 1.3, 0.3])));
	}
	return { outline: toPath([...lead, ...trail.reverse()]), rays: rays.join("") };
}

/** The dorsal fin: a low sail outside the rim from `fromDeg` toward the tail (decreasing angle), raked back. */
function createDorsal(R: number, fromDeg: number, spanDeg: number, simple: boolean, seed: number): FinArt {
	const height = R * (simple ? 0.2 : 0.18);
	const steps = 40;
	const outer: Array<Point> = [];
	const inner: Array<Point> = [];
	const rays: Array<string> = [];
	for (let i = 0; i <= steps; i++) {
		const s = i / steps;
		const sail = Math.sin(Math.PI * s ** 0.72) ** 1.15;
		const ripple = 1 + 0.1 * Math.sin(s * Math.PI * 2 * 3.5 + seed);
		const h = height * sail * ripple;
		const angle = ((fromDeg - spanDeg * s) * Math.PI) / 180;
		const lag = (-14 * s ** 1.4 * Math.PI) / 180;
		inner.push([(R - 6) * Math.cos(angle), (R - 6) * Math.sin(angle)]);
		outer.push([(R + h) * Math.cos(angle + lag), (R + h) * Math.sin(angle + lag)]);
		if (!simple && i % 5 === 2 && s > 0.08 && s < 0.9) {
			const from: Point = [(R - 2) * Math.cos(angle), (R - 2) * Math.sin(angle)];
			const to: Point = [(R + h * 0.85) * Math.cos(angle + lag), (R + h * 0.85) * Math.sin(angle + lag)];
			rays.push(toPath(strokeOutline([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to], [0.4, 1.4, 0.3])));
		}
	}
	const outline = roughen(densify([...inner, ...outer.reverse()], 6), seed, FINE_EDGE);
	return { outline: toPath(outline), rays: rays.join("") };
}

export function createKoiDetail({ radius: R, simple, seed }: DetailSpec): KoiDetail {
	const half = R * (simple ? 0.022 : 0.012);
	const barbels = [barbel([0.485, -0.5], [0.62, -0.44], [0.72, -0.27], R, half), barbel([0.47, -0.56], [0.6, -0.64], [0.7, -0.6], R, half)];
	const patches = (list: ReadonlyArray<Patch>, base: number, turned = false): string =>
		joinPaths(list.map((patch, i) => patchPath(patch, R, seed + base + i * 7, turned)));
	return {
		barbels: joinPaths(barbels),
		pectoral: createPectoral(R, simple),
		dorsal: createDorsal(R, 224, 74, simple, seed + 11),
		scaleSize: R * 0.12,
		patches: {
			redWhite: patches(simple ? GLYPH_RED_WHITE : RED_WHITE, 400, true),
			blackWhite: patches(simple ? GLYPH_BLACK_WHITE : BLACK_WHITE, 100),
			blackRed: simple ? "" : patches(BLACK_RED, 200),
		},
	};
}
