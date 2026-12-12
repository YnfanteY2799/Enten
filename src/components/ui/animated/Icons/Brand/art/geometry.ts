/**
 * Small 2D helpers for building the icon's vector art. Everything works on plain point arrays and ends in an SVG
 * path string, so the art modules read like the drawing steps they describe.
 */

export type Point = readonly [x: number, y: number];

/** Path coordinates are rounded to 0.1 design units: invisible at any size, and keeps the DOM small. */
const PRECISION = 10;

function round(value: number): number {
	return Math.round(value * PRECISION) / PRECISION;
}

/** `M x y L x y …` through the points, closed with `Z` for shapes. */
export function toPath(points: ReadonlyArray<Point>, closed = true): string {
	const [first, ...rest] = points;
	if (!first) return "";
	const lines = rest.map(([x, y]) => `L${round(x)} ${round(y)}`).join("");
	return `M${round(first[0])} ${round(first[1])}${lines}${closed ? "Z" : ""}`;
}

/** Several shapes in one path (one DOM node). */
export function joinPaths(paths: ReadonlyArray<string>): string {
	return paths.join("");
}

/** `count + 1` evenly spaced values from `from` to `to`, inclusive. */
export function range(from: number, to: number, count: number): Array<number> {
	return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
}

/** Points on a circle (angles in degrees, y down, so positive angles turn clockwise on screen). */
export function arc(center: Point, radius: number, fromDeg: number, toDeg: number, segments: number): Array<Point> {
	return range(fromDeg, toDeg, segments).map((deg) => {
		const rad = (deg * Math.PI) / 180;
		return [center[0] + radius * Math.cos(rad), center[1] + radius * Math.sin(rad)];
	});
}

/** Unit normal (pointing left of the direction of travel) at point `i` of a polyline. */
export function normalAt(points: ReadonlyArray<Point>, i: number): Point {
	const previous = points[Math.max(i - 1, 0)] ?? [0, 0];
	const next = points[Math.min(i + 1, points.length - 1)] ?? [0, 0];
	const dx = next[0] - previous[0];
	const dy = next[1] - previous[1];
	const length = Math.hypot(dx, dy) || 1;
	return [-dy / length, dx / length];
}

/**
 * Brush-stroke outline around a polyline: `halfWidths[i]` on each side of point `i`.
 * Returns a closed polygon (left side out, right side back), the vector version of one stroke of ink.
 */
export function strokeOutline(points: ReadonlyArray<Point>, halfWidths: ReadonlyArray<number>): Array<Point> {
	const left: Array<Point> = [];
	const right: Array<Point> = [];
	points.forEach(([x, y], i) => {
		const [nx, ny] = normalAt(points, i);
		const width = halfWidths[i] ?? 0;
		left.push([x + nx * width, y + ny * width]);
		right.push([x - nx * width, y - ny * width]);
	});
	return [...left, ...right.reverse()];
}

type TaperOptions = {
	/** Fraction of the stroke over which it swells from `min` to `max`. */
	rise?: number;
	/** Fraction at the end over which it thins back down. */
	fall?: number;
	min?: number;
	/** < 1 swells quickly (blunt), > 1 slowly (pointed). */
	power?: number;
};

/** Width profile of a hand-drawn stroke: thin start, full body, thin end. */
export function taper(count: number, max: number, { rise = 0.15, fall = 0.35, min = 0, power = 0.8 }: TaperOptions = {}): Array<number> {
	return Array.from({ length: count }, (_, i) => {
		const u = i / (count - 1);
		const k = u < rise ? (u / rise) ** power : u > 1 - fall ? ((1 - u) / fall) ** power : 1;
		return min + (max - min) * k;
	});
}

/** Linear interpolation between two points. */
export function lerpPoint(a: Point, b: Point, t: number): Point {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** One circle as a path segment, so hundreds of specks fit in a single element. */
export function circlePath(x: number, y: number, r: number): string {
	const rr = Math.round(r * 10) / 10;
	return `M${Math.round((x - rr) * 10) / 10} ${Math.round(y * 10) / 10}a${rr} ${rr} 0 1 0 ${2 * rr} 0a${rr} ${rr} 0 1 0 ${-2 * rr} 0`;
}
