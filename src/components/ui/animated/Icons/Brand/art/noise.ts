import { normalAt, type Point } from "./geometry.ts";

/**
 * Seeded randomness for the hand-drawn look. Everything is deterministic, so the art is identical on every load,
 * on the server and in the browser, and costs nothing per frame: the roughness lives in the path geometry.
 */

/** mulberry32: tiny, fast, good enough for art. Returns numbers in [0, 1). */
export function createRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * Smooth 1D value noise in [-1, 1], periodic over `period` lattice cells (so a closed outline has no seam).
 * Cosine-interpolated random values: wobbles, not spikes.
 */
export function createLoopNoise(seed: number, period: number): (t: number) => number {
	const random = createRandom(seed);
	const cells = Math.max(3, Math.round(period));
	const values = Array.from({ length: cells }, () => random() * 2 - 1);
	return (t: number) => {
		const x = (((t % 1) + 1) % 1) * cells;
		const i = Math.floor(x);
		const blend = (1 - Math.cos((x - i) * Math.PI)) / 2;
		const a = values[i % cells] ?? 0;
		const b = values[(i + 1) % cells] ?? 0;
		return a + (b - a) * blend;
	};
}

/** One layer of edge wobble: how far the edge moves (design units) and roughly how long one wobble is. */
export type Wobble = { amplitude: number; wavelength: number };

/** Edge roughness for ink on washi: a slow wander plus a fine ragged edge. */
export const INK_EDGE: ReadonlyArray<Wobble> = [
	{ amplitude: 2.4, wavelength: 140 },
	{ amplitude: 1, wavelength: 34 },
	{ amplitude: 0.6, wavelength: 9 },
];

/** Thin parts (fins, sword fittings) get only the fine ragged edge. */
export const FINE_EDGE: ReadonlyArray<Wobble> = [
	{ amplitude: 0.8, wavelength: 26 },
	{ amplitude: 0.6, wavelength: 8 },
];

function perimeter(points: ReadonlyArray<Point>, closed: boolean): number {
	let total = 0;
	const count = closed ? points.length : points.length - 1;
	for (let i = 0; i < count; i++) {
		const a = points[i] ?? [0, 0];
		const b = points[(i + 1) % points.length] ?? [0, 0];
		total += Math.hypot(b[0] - a[0], b[1] - a[1]);
	}
	return total;
}

/**
 * Push each point along its normal by layered loop noise, so a clean outline gets the uneven edge of a brush.
 * `closed` outlines wrap seamlessly; open ones (seams, strokes) use the same noise along their length.
 */
export function roughen(points: ReadonlyArray<Point>, seed: number, wobbles: ReadonlyArray<Wobble> = INK_EDGE, closed = true): Array<Point> {
	const length = perimeter(points, closed);
	const layers = wobbles.map((wobble, k) => ({ amplitude: wobble.amplitude, noise: createLoopNoise(seed + 101 * k, length / wobble.wavelength) }));

	let travelled = 0;
	return points.map((point, i) => {
		if (i > 0) {
			const previous = points[i - 1] ?? point;
			travelled += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
		}
		const t = travelled / (length || 1);
		const offset = layers.reduce((sum, layer) => sum + layer.amplitude * layer.noise(t), 0);
		const [nx, ny] = normalAt(points, i);
		return [point[0] + nx * offset, point[1] + ny * offset];
	});
}

/** Insert points so no edge is longer than `maxStep`; roughening needs enough vertices to wobble. */
export function densify(points: ReadonlyArray<Point>, maxStep: number, closed = true): Array<Point> {
	const out: Array<Point> = [];
	const count = closed ? points.length : points.length - 1;
	for (let i = 0; i < count; i++) {
		const a = points[i] ?? [0, 0];
		const b = points[(i + 1) % points.length] ?? [0, 0];
		const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxStep));
		for (let s = 0; s < steps; s++) out.push([a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps]);
	}
	if (!closed) {
		const last = points[points.length - 1];
		if (last) out.push(last);
	}
	return out;
}
