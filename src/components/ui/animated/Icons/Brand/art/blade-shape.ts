import { circlePath, joinPaths, normalAt, range, strokeOutline, taper, toPath, type Point } from "./geometry.ts";
import { densify, FINE_EDGE, roughen } from "./noise.ts";

/**
 * The blade silhouette both swords share (Magatsumi and Enten), so the glint clip, the slash flash and the draw mask
 * fit whichever one is in the hand. Each sword paints its own steel, hamon and fittings on top (`magatsumi.ts`,
 * `enten-blade.ts`).
 *
 * Local frame: x runs along the sword from the tsuba (0) toward the tip; +y is the cutting-edge side. The blade
 * curves slightly toward the spine (sori). `EntenArt` places and rotates the sword on the canvas.
 */

/** Which sword is in the slot: Magatsumi (always, unless `breakLoop` has swapped in Enten). */
export type SwordKind = "magatsumi" | "enten";

export type SwordSpec = {
	/** Blade length from the tsuba to where the tip curve starts. */
	length: number;
	/** Blade width at the tsuba. */
	width: number;
	/** Handle length. */
	hilt: number;
	/** Curvature: how far the tip bends toward the spine. */
	sori: number;
	/** Glyph drawing: heavier outlines, fewer details. */
	simple: boolean;
	seed: number;
};

export type BladeShape = {
	/** Silhouette path: each sword's fill, the glint clip and the shard clips are cut from it. */
	blade: string;
	/** The outline polylines: the back (mune) and the cutting edge, both running from the habaki to the point. */
	spine: Array<Point>;
	edgeLine: Array<Point>;
	/** The edge from the yokote to the point (the fukura), on its own: the hamon's boshi follows it. */
	fukura: Array<Point>;
	/** The point of the kissaki. */
	point: Point;
	/** The shinogi (ridge line) from the habaki to the yokote, then the ko-shinogi curving into the point. */
	ridge: Array<Point>;
	/** The shinogi-ji: the narrow flat between the back and the ridge (drawn a shade darker than the hira below it). */
	shinogiJi: string;
	/** Centre line of the blade (y of the bend) and its half-width at x. */
	bend: (x: number) => number;
	halfWidth: (x: number) => number;
	/** Where the edge starts sweeping up into the point, and how far the tip reaches. */
	yokote: number;
	tipX: number;
	/** The handle's gentle bend (continues the sori backwards). */
	bendHilt: (x: number) => number;
	/** Half-width at the tsuba, for the sheen gradients. */
	bladeHalfWidth: number;
};

/** Blade narrows to this fraction of its width at the tip (v6.9: 0.3, v6.8: 0.22). */
const BLADE_TAPER = 0.38;
/**
 * The kissaki: the yokote sits this many base widths before `length`, and the point reaches `reachWidths` past it, so the
 * point is about 2.2 times as long as the blade is wide there (a chu-kissaki). The point sits a hair below the back.
 */
export const TIP = { yokoteWidths: 0.85, reachWidths: 0.55, pointDrop: 0.1 } as const;
/** The shinogi runs about a third of the way from the back to the edge. */
export const SHINOGI_AT = 0.34;

type Bezier = readonly [Point, Point, Point, Point];

function bezier([p0, p1, p2, p3]: Bezier, count: number): Array<Point> {
	return range(0, 1, count).map((t): Point => {
		const u = 1 - t;
		const a = u * u * u;
		const b = 3 * u * u * t;
		const c = 3 * u * t * t;
		const d = t * t * t;
		return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
	});
}

export function createBladeShape(spec: SwordSpec): BladeShape {
	const { length: L, width: wb, hilt, sori } = spec;
	const bend = (x: number) => -sori * (x / L) ** 2;
	const slope = (x: number) => (-2 * sori * x) / L ** 2;
	const bendHilt = (x: number) => -sori * 0.25 * (x / hilt) ** 2;
	const halfWidth = (x: number) => (wb * (1 - (BLADE_TAPER * x) / L)) / 2;
	const yokote = L - wb * TIP.yokoteWidths;
	const tipX = L + wb * TIP.reachWidths;
	const reach = tipX - yokote;
	const hw = halfWidth(yokote);
	const back = (x: number) => bend(x) - halfWidth(x);
	const edgeAt = (x: number) => bend(x) + halfWidth(x);
	const ridgeAt = (x: number) => back(x) + 2 * halfWidth(x) * SHINOGI_AT;
	const taperSlope = (wb * BLADE_TAPER) / (2 * L);
	const point: Point = [tipX, bend(tipX) - hw + 2 * hw * TIP.pointDrop];

	// The back runs on and turns down a touch into the point; the edge sweeps up in a full convex curve (fukura) to
	// meet it, so the two lines close in a sharp point; the ko-shinogi runs from the end of the ridge into the point.
	const xs = range(14, yokote, 80);
	const mune = bezier(
		[
			[yokote, back(yokote)],
			[yokote + reach * 0.45, back(yokote) + (slope(yokote) + taperSlope) * reach * 0.45],
			[tipX - reach * 0.3, point[1] - hw * 0.08],
			point,
		],
		12,
	);
	const fukura = bezier(
		[
			[yokote, edgeAt(yokote)],
			[yokote + reach * 0.5, edgeAt(yokote) + (slope(yokote) - taperSlope) * reach * 0.5],
			[tipX - reach * 0.12, point[1] + hw * 0.62],
			point,
		],
		18,
	);
	const koShinogi = bezier(
		[[yokote, ridgeAt(yokote)], [yokote + reach * 0.4, ridgeAt(yokote) + slope(yokote) * reach * 0.4], [tipX - reach * 0.35, point[1] + hw * 0.06], point],
		10,
	);
	const spine: Array<Point> = [...xs.map((x): Point => [x, back(x)]), ...mune.slice(1)];
	const edgeLine: Array<Point> = [...xs.map((x): Point => [x, edgeAt(x)]), ...fukura.slice(1)];
	const ridge: Array<Point> = [...range(14, yokote, 40).map((x): Point => [x, ridgeAt(x)]), ...koShinogi.slice(1)];
	const outline = [...spine, ...[...edgeLine].reverse()];
	const shinogiJi = toPath([...spine, ...[...ridge].reverse()]);

	return {
		// Polished steel has a crisp edge (no ink wobble), so the shinogi-ji and hamon fit it exactly.
		blade: toPath(outline),
		spine,
		edgeLine,
		fukura,
		point,
		ridge,
		shinogiJi,
		bend,
		halfWidth,
		yokote,
		tipX,
		bendHilt,
		bladeHalfWidth: halfWidth(0),
	};
}

/** The fine line work on the steel: a thin dark back (mune) line, a hairline edge, the ridge and the yokote. */
export type BladeLines = {
	/** Thin dark line down the back, tapering into the point (a filled stroke). */
	mune: string;
	/** Hairline along the cutting edge (open path). */
	edge: string;
	/** The shinogi and ko-shinogi (open path). */
	ridge: string;
	/** Across the blade at the yokote, from the ridge to the edge (open path). */
	yokote: string;
	/** The reflected highlight streak on the hira, just under the ridge (a filled, tapered stroke). */
	highlight: string;
	/** A second, fainter streak lower on the hira (full drawing only). */
	glow: string;
};

export function createBladeLines(shape: BladeShape, spec: SwordSpec, from: number): BladeLines {
	const { spine, edgeLine, ridge, bend, halfWidth, yokote } = shape;
	const { simple } = spec;
	const mune = spine.filter(([x]) => x >= from);
	const streak = (share: number, x0: number, x1: number, width: number) => {
		const line = range(x0, x1, 40).map((x): Point => [x, bend(x) - halfWidth(x) + 2 * halfWidth(x) * share]);
		return toPath(strokeOutline(line, taper(line.length, width, { rise: 0.25, fall: 0.45, min: 0.15, power: 1.3 })));
	};
	return {
		mune: toPath(strokeOutline(mune, taper(mune.length, simple ? 2.6 : 0.85, { rise: 0.02, fall: 0.12, min: 0.3 }))),
		edge: toPath(
			edgeLine.filter(([x]) => x >= from),
			false,
		),
		ridge: toPath(
			ridge.filter(([x]) => x >= from),
			false,
		),
		yokote: toPath(
			[
				[yokote + 0.5, bend(yokote) - halfWidth(yokote) + 2 * halfWidth(yokote) * SHINOGI_AT],
				[yokote - 1.5, bend(yokote) + halfWidth(yokote) * 0.97],
			],
			false,
		),
		highlight: streak(SHINOGI_AT + 0.09, from + 20, yokote - 40, halfWidth(0) * (simple ? 0.11 : 0.075)),
		glow: simple ? "" : streak(0.62, from + 120, yokote - 160, halfWidth(0) * 0.12),
	};
}

/**
 * Wavy hamon boundary from the habaki to the yokote: `offset(x)` is its distance from the centre line toward the edge,
 * as a fraction of the half-width. In the point it turns into the boshi: a calm line that follows the fukura in, narrowing,
 * and turns back toward the back short of the tip. Returns the band between that line and the edge (closed) and the line
 * itself (open).
 */
export function createHamon(shape: BladeShape, from: number, offset: (x: number) => number, samples: number): { band: string; line: string } {
	const { bend, halfWidth, yokote, edgeLine, fukura } = shape;
	const line = range(from, yokote, samples).map((x): Point => [x, bend(x) + halfWidth(x) * offset(x)]);
	const start = halfWidth(yokote) * (1 - offset(yokote));
	const boshiEnd = Math.floor(fukura.length * 0.8);
	const boshi = fukura.slice(1, boshiEnd).map(([x, y], i): Point => {
		const [nx, ny] = normalAt(fukura, i + 1);
		const t = (i + 1) / (boshiEnd - 1);
		const inset = start * (1 - 0.5 * t);
		// The normal of the fukura (travelling toward the point) points up, into the blade.
		return [x + nx * -inset, y + ny * -inset];
	});
	// The band follows the boundary out, then comes back along the edge (inset a hair so it never spills past the outline).
	const edgeBack = [...edgeLine.filter(([x]) => x >= from && x <= yokote), ...fukura.slice(1, boshiEnd)].map(([x, y]): Point => [x, y - 0.6]).reverse();
	const boundary = [...line, ...boshi];
	return { band: toPath([...boundary, ...edgeBack]), line: toPath(boundary, false) };
}

/** The handle (tsuka) in the sword frame: an hourglass, widest at the fuchi, narrowing toward the middle and swelling a little at the kashira. */
export type Tsuka = {
	path: string;
	/** Half-width at local x (x runs from `start` down to `end`, both negative). */
	half: (x: number) => number;
	start: number;
	end: number;
};

/** How much the handle narrows toward its middle, and how much it swells again at the kashira (fractions of its width). */
const TSUKA_WAIST = 0.14;
const TSUKA_SWELL = 0.04;

export function createTsuka(shape: BladeShape, hilt: number, width: number, start: number, seed: number): Tsuka {
	const end = -hilt;
	const span = start - end;
	const form = (u: number) => 1 - TSUKA_WAIST * Math.sin(Math.PI * u ** 0.9) + TSUKA_SWELL * u ** 3;
	const half = (x: number) => (width / 2) * form(Math.min(1, Math.max(0, (start - x) / span)));
	const xs = range(start, end, 28);
	const top = xs.map((x): Point => [x, shape.bendHilt(-x) - half(x)]);
	const bottom = xs.map((x): Point => [x, shape.bendHilt(-x) + half(x)]).reverse();
	return { path: toPath(roughen(densify([...top, ...bottom], 10), seed, FINE_EDGE)), half, start, end };
}

/**
 * The cord wrap (tsuka-maki): cords cross in X's down the handle, and the pale sharkskin shows in the diamonds between
 * them. `cords` is one open path (draw it twice, wide in the cord colour and thin in a highlight, so it reads as twisted
 * cord); `diamonds` are the sharkskin cells; `centers` are the cell centres.
 */
export type Ito = { cords: string; diamonds: string; centers: Array<Point>; pitch: number };

export function createIto(shape: BladeShape, tsuka: Tsuka, count: number, from: number, to: number, cellScale: number): Ito {
	const pitch = (from - to) / count;
	const at = (x: number, side: number): Point => [x, shape.bendHilt(-x) + side * tsuka.half(x) * 0.97];
	const clipX = (a: Point, b: Point): [Point, Point] => {
		// Trim a segment to the wrapped span (the first and last X are half X's).
		const t = (x: number) => (x - a[0]) / (b[0] - a[0]);
		const lo = Math.max(0, Math.min(t(from), t(to)));
		const hi = Math.min(1, Math.max(t(from), t(to)));
		const point = (u: number): Point => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
		return [point(lo), point(hi)];
	};
	const cords: Array<string> = [];
	for (let k = 0; k <= count; k++) {
		const crossing = from - pitch * k;
		for (const side of [1, -1]) {
			const [p, q] = clipX(at(crossing + pitch / 2, side), at(crossing - pitch / 2, -side));
			cords.push(toPath([p, q], false));
		}
	}
	const centers = range(0, count - 1, count - 1).map((k): Point => {
		const x = from - pitch * (k + 0.5);
		return [x, shape.bendHilt(-x)];
	});
	const diamonds = centers.map(([x, y]) => {
		const h = tsuka.half(x) * cellScale;
		const l = (pitch / 2) * cellScale;
		return toPath([
			[x - l, y],
			[x, y - h],
			[x + l, y],
			[x, y + h],
		]);
	});
	return { cords: joinPaths(cords), diamonds: joinPaths(diamonds), centers, pitch };
}

/** The fuchi: a thin collar on the handle against the tsuba (from the tsuba's handle-side rim `rim`, `length` long). */
export function createFuchi(shape: BladeShape, tsuka: Tsuka, rim: number, length: number): { path: string; line: string } {
	const x0 = -rim + 3;
	const x1 = -rim - length;
	const side = (x: number, s: number): Point => [x, shape.bendHilt(-x) + s * tsuka.half(x) * 1.16];
	return {
		path: toPath([side(x0, -1), side(x1, -1), side(x1, 1), side(x0, 1)]),
		line: toPath([side(x1 + length * 0.35, -1), side(x1 + length * 0.35, 1)], false),
	};
}

/** The kashira: a small neat cap on the handle's end (a thin collar, then a shallow dome); `boss` adds a tiny flower on it. */
export function createKashiraCap(shape: BladeShape, tsuka: Tsuka, length: number, boss: boolean): { path: string; lines: string } {
	const end = tsuka.end;
	const half = tsuka.half(end);
	const collarHalf = half * 1.05;
	const capHalf = half * 0.98;
	const step = 5;
	const hilt = (x: number, y: number): Point => [x, y + shape.bendHilt(-x)];
	const dome = range(90, -90, 16).map((deg): Point => {
		const rad = (deg * Math.PI) / 180;
		return hilt(end - step - length * Math.cos(rad), capHalf * Math.sin(rad));
	});
	const path = toPath([hilt(end + 3, -collarHalf), hilt(end + 3, collarHalf), hilt(end - step, collarHalf), ...dome, hilt(end - step, -collarHalf)]);
	const ring = toPath([hilt(end - step, -collarHalf), hilt(end - step, collarHalf)], false);
	const flower = boss ? circlePath(end - step - length * 0.55, shape.bendHilt(-(end - step - length * 0.55)), half * 0.17) : "";
	return { path, lines: joinPaths([ring, flower]) };
}

/** Closed outline from a polar radius function, squashed along x (the fitting seen at an angle). */
export function polarShape(center: Point, radius: (angle: number) => number, squashX: number, samples: number, clockwise = true): Array<Point> {
	const angles = range(0, 2 * Math.PI, samples).slice(0, -1);
	const points = angles.map((t): Point => [center[0] + radius(t) * squashX * Math.cos(t), center[1] + radius(t) * Math.sin(t)]);
	return clockwise ? points : points.reverse();
}

/** The habaki: a collar round the blade from `from` to `to` (local x), standing a little proud of the blade. */
export function createHabaki(shape: BladeShape, from: number, to: number): string {
	const { bend, halfWidth } = shape;
	const proud = 3;
	return toPath([
		[from, bend(from) - halfWidth(from) - proud],
		[to, bend(to) - halfWidth(to) - proud + 1],
		[to, bend(to) + halfWidth(to) + proud - 1],
		[from, bend(from) + halfWidth(from) + proud],
	]);
}
