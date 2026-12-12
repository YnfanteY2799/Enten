import { normalAt, toPath, type Point } from "./geometry.ts";
import { createRandom } from "./noise.ts";

type BristleOptions = {
	/** Number of separate hair groups across the stroke. */
	bristles: number;
	/** 0 = wet, solid stroke; 1 = dry brush whose bristles separate toward the end. */
	dry?: number;
	seed: number;
	/** How much the bristle ends vary in length (fraction of the stroke). */
	endJitter?: number;
};

export type BristleStroke = { d: string; opacity: number };

/**
 * A dry-brush stroke as separate bristle bands. Each band covers a slice of the stroke width, thins as the brush
 * runs dry toward the end, and stops at a slightly different point, which gives the broken, streaky sumi-e edge.
 */
export function bristleStroke(points: ReadonlyArray<Point>, halfWidths: ReadonlyArray<number>, options: BristleOptions): Array<BristleStroke> {
	const { bristles, dry = 0, seed, endJitter = 0.12 } = options;
	const random = createRandom(seed);
	const last = points.length - 1;
	const strokes: Array<BristleStroke> = [];

	for (let b = 0; b < bristles; b++) {
		// Neighbouring bands overlap a little so a wet stroke reads as one shape.
		const low = -1 + (2 * b) / bristles - 0.06;
		const high = -1 + (2 * (b + 1)) / bristles + 0.06;
		const end = 1 - (random() < 0.7 ? random() * endJitter : random() * endJitter * 3);
		const start = random() * 0.04;
		const first = Math.floor(start * last);
		const final = Math.max(Math.floor(end * last), 2);

		const left: Array<Point> = [];
		const right: Array<Point> = [];
		for (let i = first; i <= final && i <= last; i++) {
			const u = i / last;
			const separation = dry * Math.max(0, (u - 0.35) / 0.65) ** 1.2;
			const middle = (low + high) / 2;
			const half = ((high - low) / 2) * (1 - 0.75 * separation);
			const [x, y] = points[i] ?? [0, 0];
			const [nx, ny] = normalAt(points, i);
			const width = halfWidths[i] ?? 0;
			left.push([x + nx * width * (middle + half), y + ny * width * (middle + half)]);
			right.push([x + nx * width * (middle - half), y + ny * width * (middle - half)]);
		}
		// Each bristle carries a slightly different load of ink.
		if (left.length > 1) strokes.push({ d: toPath([...left, ...right.reverse()]), opacity: 0.82 + 0.18 * random() });
	}
	return strokes;
}
