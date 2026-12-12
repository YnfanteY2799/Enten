import { joinPaths, normalAt, strokeOutline, taper, toPath, type Point } from "./geometry.ts";
import { createRandom } from "./noise.ts";

/**
 * The great wave of the ukiyo-e entrance, after Hokusai's "Under the Wave off Kanagawa" (c. 1831): a Prussian-blue
 * crest that rises from the lower left and curls to the right, its lip breaking into claw-like fingers of foam, with
 * lighter stripes running along the face, a deep-blue hollow under the curl and a smaller swell behind it.
 *
 * Woodblock prints are flat: every part is one flat colour with a keyblock line around it, so the wave is a handful of
 * plain paths (no gradients, no filters). Coordinates are on the 1024 canvas.
 */

export type ClawSpec = { count: number; length: [number, number]; width: number };

export type WaveSpec = {
	seed: number;
	/** Lines of lighter blue along the face. */
	stripes: number;
	claws: ClawSpec;
	/** Foam fingers on the small swell behind. */
	swellClaws: number;
	/** Keyblock line width. */
	keyline: number;
	/** Spray dots thrown off the crest (positions only; the entrance moves them). */
	spray: number;
};

export type SprayDot = { x: number; y: number; r: number };

export type WaveArt = {
	/** The whole water mass in front: the big wave and the swell, down to below the tile. */
	body: string;
	/** Deep blue under the curl (double-printed blue in the original). */
	hollow: string;
	/** Light-blue stripes along the face (stroked, clipped to the body). */
	stripes: string;
	stripeWidth: number;
	/** White foam: the crest band, the claw fingers and the swell's foam, as one fill. */
	foam: string;
	/** Keyblock outlines: body edge, foam edges, claws. Stroked. */
	keyline: string;
	keylineWidth: number;
	/** Crest apex (spray leaves from around it). */
	crest: Point;
	spray: Array<SprayDot>;
};

type Segment = [c1: Point, c2: Point, end: Point];

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
	const u = 1 - t;
	const a = u * u * u;
	const b = 3 * u * u * t;
	const c = 3 * u * t * t;
	const d = t * t * t;
	return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

/** Samples a chain of cubic Béziers into a polyline (`perSegment` points each). */
function sampleChain(start: Point, segments: ReadonlyArray<Segment>, perSegment: number): Array<Point> {
	const points: Array<Point> = [start];
	let from = start;
	for (const [c1, c2, end] of segments) {
		for (let i = 1; i <= perSegment; i++) points.push(cubic(from, c1, c2, end, i / perSegment));
		from = end;
	}
	return points;
}

/** Offsets a polyline along its normal by `depth(i)` (positive = left of travel, which on the y-down canvas is clockwise: below a rightward line). */
function offset(points: ReadonlyArray<Point>, depth: (i: number, u: number) => number): Array<Point> {
	return points.map(([x, y], i) => {
		const [nx, ny] = normalAt(points, i);
		const d = depth(i, i / (points.length - 1));
		return [x + nx * d, y + ny * d];
	});
}

/** Sub-range of a polyline by fraction of its points. */
function slice(points: ReadonlyArray<Point>, from: number, to: number): Array<Point> {
	const n = points.length - 1;
	return points.slice(Math.round(from * n), Math.round(to * n) + 1);
}

/**
 * The face of the big wave, travelling left → right along the top: up from the left edge to the apex, over the lip and
 * hooking down at the tip. Positive normal offsets go into the water, negative ones out into the air.
 */
const SURFACE: { start: Point; segments: Array<Segment> } = {
	start: [-60, 900],
	segments: [
		[
			[30, 820],
			[100, 620],
			[250, 566],
		],
		[
			[360, 528],
			[470, 556],
			[530, 612],
		],
		[
			[566, 646],
			[574, 690],
			[552, 716],
		],
	],
};

/**
 * Underside of the curl: from the hooked tip back in under the lip to the pocket, then the concave front face falling
 * forward to the trough.
 */
const CURL_UNDERSIDE: Array<Segment> = [
	[
		[530, 690],
		[500, 666],
		[462, 666],
	],
	[
		[428, 668],
		[404, 700],
		[410, 744],
	],
	[
		[418, 800],
		[470, 846],
		[540, 868],
	],
];

/** The trough and the swell behind, out past the right edge and down below the tile. */
const SWELL: { start: Point; segments: Array<Segment> } = {
	start: [540, 868],
	segments: [
		[
			[600, 884],
			[650, 850],
			[710, 826],
		],
		[
			[790, 798],
			[880, 800],
			[940, 838],
		],
		[
			[990, 870],
			[1040, 860],
			[1090, 840],
		],
	],
};

const BOTTOM = 1150;

/** Where the black koi leaps out of the wave: the pocket under the curl (canvas). */
export const UKIYOE_LEAP_FROM: Point = [470, 740];

function claw(base: Point, along: Point, out: Point, length: number, width: number, hook: number): Array<Point> {
	// A finger of foam: leaves the lip outward, bends forward along the wave and hooks back at the tip, like a talon.
	const steps = 9;
	const spine: Array<Point> = Array.from({ length: steps }, (_, i) => {
		const t = i / (steps - 1);
		const reach = length * t;
		const bend = length * hook * t * t;
		return [base[0] + out[0] * reach + along[0] * bend, base[1] + out[1] * reach + along[1] * bend];
	});
	return strokeOutline(spine, taper(steps, width, { rise: 0.05, fall: 0.6, min: 0.6, power: 1.2 }));
}

export function createWaveArt(spec: WaveSpec): WaveArt {
	const random = createRandom(spec.seed);
	const surface = sampleChain(SURFACE.start, SURFACE.segments, 28);
	const underside = sampleChain(surface[surface.length - 1] ?? SURFACE.start, CURL_UNDERSIDE, 16);
	const swell = sampleChain(SWELL.start, SWELL.segments, 20);
	const outline: Array<Point> = [...surface, ...underside.slice(1), ...swell.slice(1), [1090, BOTTOM], [-60, BOTTOM]];

	// Hollow: the deep-blue face under the lip, a crescent inside the concave front (the "double-printed" blue).
	const face = slice(underside, 0.12, 1);
	const hollowInner = offset(face, (_i, u) => 70 * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.8);
	const hollow: Array<Point> = [...face, ...hollowInner.reverse()];

	// Stripes along the face, below the foam band, getting longer toward the base.
	const stripeLines = Array.from({ length: spec.stripes }, (_, k) => {
		const depth = 74 + k * 44;
		return toPath(
			offset(slice(surface, 0.04, 0.7 - k * 0.06), () => depth),
			false,
		);
	});

	// Foam band on the crest: thickest at the apex, with a scalloped lower edge.
	const band = slice(surface, 0.3, 0.86);
	const inner = offset(band, (i, u) => 12 + 40 * Math.sin(Math.PI * u) ** 0.7 + 10 * Math.abs(Math.sin(i * 0.9)));
	const foamBand: Array<Point> = [...band, ...inner.reverse()];

	// Claws: along the outer lip, from just past the apex to the tip, pointing outward and hooking forward.
	const lip = slice(surface, 0.6, 1);
	const claws: Array<Array<Point>> = [];
	for (let k = 0; k < spec.claws.count; k++) {
		const i = Math.round(((k + 0.5) / spec.claws.count) * (lip.length - 1));
		const base = lip[i] ?? lip[0] ?? [0, 0];
		const [nx, ny] = normalAt(lip, i);
		const next = lip[Math.min(i + 1, lip.length - 1)] ?? base;
		const prev = lip[Math.max(i - 1, 0)] ?? base;
		const tl = Math.hypot(next[0] - prev[0], next[1] - prev[1]) || 1;
		const along: Point = [(next[0] - prev[0]) / tl, (next[1] - prev[1]) / tl];
		const [minLength, maxLength] = spec.claws.length;
		// Longer fingers toward the lip tip, where the crest breaks over.
		const length = minLength + (maxLength - minLength) * (k / Math.max(1, spec.claws.count - 1)) * (0.8 + 0.4 * random());
		claws.push(claw(base, along, [-nx, -ny], length, spec.claws.width, 0.9 + 0.5 * random()));
	}

	// Foam on the swell: small scallops riding its top.
	const swellTop = slice(swell, 0.3, 0.95);
	const swellFoam: Array<Array<Point>> = [];
	for (let k = 0; k < spec.swellClaws; k++) {
		const i = Math.round(((k + 0.5) / spec.swellClaws) * (swellTop.length - 1));
		const base = swellTop[i] ?? [0, 0];
		const [nx, ny] = normalAt(swellTop, i);
		swellFoam.push(claw(base, [1, 0.15], [-nx, -ny], 22 + 10 * random(), spec.claws.width * 0.7, 1.1));
	}

	const foamShapes = [foamBand, ...claws, ...swellFoam];
	const foam = joinPaths(foamShapes.map((shape) => toPath(shape)));
	const keyline = joinPaths([toPath(outline), ...foamShapes.map((shape) => toPath(shape)), toPath(hollow)]);

	const crest = surface[Math.round(surface.length * 0.45)] ?? [235, 585];
	// Spray: Hokusai's falling "snow" of foam over the lip, scattered in a fan above the claws.
	const spray: Array<SprayDot> = Array.from({ length: spec.spray }, () => {
		const angle = (-205 + random() * 110) * (Math.PI / 180);
		const distance = 50 + random() * 150;
		return { x: crest[0] + 40 + Math.cos(angle) * distance, y: crest[1] + Math.sin(angle) * distance * 0.7, r: 4 + random() * 5 };
	});

	return {
		body: toPath(outline),
		hollow: toPath(hollow),
		stripes: joinPaths(stripeLines),
		stripeWidth: spec.keyline * 1.6,
		foam,
		keyline,
		keylineWidth: spec.keyline,
		crest,
		spray,
	};
}
