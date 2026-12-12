import { joinPaths, toPath, type Point } from "./geometry.ts";
import { createRandom } from "./noise.ts";
import { glyphPath } from "./ukiyoe-print.ts";

/**
 * The click's iai slash: a brush stroke that sweeps along the blade line, bowed out to one side of it, from beyond the
 * pommel end of the tile to beyond the point. Each frame only the stretch between the dry tail and the head is drawn,
 * always as a whole tapered stroke (pointed at both ends, heaviest a third of the way back from the head), so it reads as
 * one flick of the brush at every moment rather than a dashed line.
 */

/** Half-length of the arc along the blade, how far it bows off the blade line, and its heaviest half-width (canvas). */
const ARC = { halfLength: 640, bow: 120, samples: 56 } as const;
const STROKE = { halfWidth: 24, coreShare: 0.32, coreShift: -0.28, peakAt: 0.68 } as const;
/** Edge wobble of the brush stroke, fixed per side so the edge does not boil while it is drawn. */
const WOBBLE = { amplitude: 0.16, samplesPerBump: 5 } as const;

export type SlashGeometry = { centerline: Array<Point>; normals: Array<Point>; wobble: Array<number> };

/** The arc for one side of the blade (`side` 1 bows toward the cut axis, -1 the other way), tilted `tilt` degrees. */
export function createSlashGeometry(center: Point, katanaRotation: number, side: 1 | -1, tilt: number): SlashGeometry {
	const radians = ((katanaRotation + tilt) * Math.PI) / 180;
	const along: Point = [Math.cos(radians), Math.sin(radians)];
	const across: Point = [-along[1] * side, along[0] * side];
	const random = createRandom(side > 0 ? 311 : 733);
	const bumps = Array.from({ length: Math.ceil(ARC.samples / WOBBLE.samplesPerBump) + 2 }, () => (random() - 0.5) * 2);
	const centerline: Array<Point> = [];
	const normals: Array<Point> = [];
	const wobble: Array<number> = [];
	for (let i = 0; i <= ARC.samples; i++) {
		const u = (i / ARC.samples) * 2 - 1;
		const bow = ARC.bow * (1 - u * u);
		centerline.push([center[0] + along[0] * u * ARC.halfLength + across[0] * bow, center[1] + along[1] * u * ARC.halfLength + across[1] * bow]);
		// d/du of the point, turned a quarter: the normal of the bowed line.
		const slope = -2 * ARC.bow * u;
		const tx = along[0] * ARC.halfLength + across[0] * slope;
		const ty = along[1] * ARC.halfLength + across[1] * slope;
		const length = Math.hypot(tx, ty) || 1;
		normals.push([-ty / length, tx / length]);
		const k = i / WOBBLE.samplesPerBump;
		const k0 = Math.floor(k);
		const f = k - k0;
		const smooth = f * f * (3 - 2 * f);
		wobble.push(1 + WOBBLE.amplitude * ((bumps[k0] ?? 0) * (1 - smooth) + (bumps[k0 + 1] ?? 0) * smooth));
	}
	return { centerline, normals, wobble };
}

function pointAt(points: ReadonlyArray<Point>, s: number): [Point, number] {
	const x = s * (points.length - 1);
	const i = Math.min(points.length - 2, Math.max(0, Math.floor(x)));
	const f = x - i;
	const a = points[i] ?? [0, 0];
	const b = points[i + 1] ?? a;
	return [[a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], i];
}

/** Brush width profile over the drawn stretch (0 = tail, 1 = head): pointed ends, heaviest at `peakAt`. */
function profile(t: number): number {
	const peak = STROKE.peakAt;
	const shaped = t < peak ? Math.sin((Math.PI / 2) * (t / peak)) ** 0.8 : Math.cos((Math.PI / 2) * ((t - peak) / (1 - peak))) ** 0.6;
	return Math.max(0, shaped);
}

const NONE = "M0 0";

/**
 * The drawn stretch from `tail` to `head` (shares of the arc) as filled paths: the stroke, and its bright core line
 * (a lit edge in the ink look, white foam on the keyline in the print look). `weight` scales the width (the glyph is
 * drawn heavier).
 */
export function slashPaths(geometry: SlashGeometry, head: number, tail: number, weight: number): { stroke: string; core: string } {
	const span = head - tail;
	if (span <= 0.002) return { stroke: NONE, core: NONE };
	// A short stretch is a thinner flick: the width grows with the drawn length, up to its full weight.
	const halfWidth = STROKE.halfWidth * weight * Math.min(1, 0.35 + span * 1.6);
	const count = Math.max(6, Math.round(span * geometry.centerline.length));
	const left: Array<Point> = [];
	const right: Array<Point> = [];
	const coreLeft: Array<Point> = [];
	const coreRight: Array<Point> = [];
	for (let k = 0; k <= count; k++) {
		const t = k / count;
		const [[x, y], i] = pointAt(geometry.centerline, tail + span * t);
		const [nx, ny] = geometry.normals[i] ?? [0, 1];
		const w = halfWidth * profile(t) * (geometry.wobble[i] ?? 1);
		left.push([x + nx * w, y + ny * w]);
		right.push([x - nx * w, y - ny * w]);
		const cw = w * STROKE.coreShare;
		const shift = w * STROKE.coreShift;
		coreLeft.push([x + nx * (shift + cw), y + ny * (shift + cw)]);
		coreRight.push([x + nx * (shift - cw), y + ny * (shift - cw)]);
	}
	return { stroke: toPath([...left, ...right.reverse()]), core: toPath([...coreLeft, ...coreRight.reverse()]) };
}

/** Seal-script-ish 斬 (zan, "cut"): 車 (the cart) beside 斤 (the axe), in a 100×100 box. */
const GLYPH_ZAN: ReadonlyArray<ReadonlyArray<Point>> = [
	[
		[6, 12],
		[44, 12],
	],
	[
		[10, 26],
		[40, 26],
		[40, 58],
		[10, 58],
		[10, 26],
	],
	[
		[10, 42],
		[40, 42],
	],
	[
		[4, 76],
		[46, 76],
	],
	[
		[25, 2],
		[25, 98],
	],
	[
		[92, 6],
		[62, 18],
	],
	[
		[62, 18],
		[61, 52],
		[54, 94],
	],
	[
		[62, 46],
		[96, 46],
	],
	[
		[80, 46],
		[80, 98],
	],
];

export type ZanSeal = { center: Point; outline: string; glyph: string; strokeWidth: number };

/** The small 斬 seal that flashes by the point: a rounded vermilion square, `size` canvas units across. */
export function createZanSeal(center: Point, size: number): ZanSeal {
	const half = size / 2;
	const r = size * 0.12;
	const [cx, cy] = center;
	const outline = `M${cx - half + r} ${cy - half}H${cx + half - r}Q${cx + half} ${cy - half} ${cx + half} ${cy - half + r}V${cy + half - r}Q${cx + half} ${cy + half} ${cx + half - r} ${cy + half}H${cx - half + r}Q${cx - half} ${cy + half} ${cx - half} ${cy + half - r}V${cy - half + r}Q${cx - half} ${cy - half} ${cx - half + r} ${cy - half}Z`;
	const pad = size * 0.17;
	return { center, outline, glyph: joinPaths([glyphPath(GLYPH_ZAN, cx - half + pad, cy - half + pad, size - 2 * pad)]), strokeWidth: size * 0.065 };
}
