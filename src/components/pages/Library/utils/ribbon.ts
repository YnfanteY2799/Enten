import { ditherAt, putCell, type Rgb } from "@/components/ui/dither/dither.ts";

type RibbonFrame = {
	/** How far along each series is, 0 to 1, side by side from the left. */
	heights: ReadonlyArray<number>;
	/** Seconds since it started. */
	time: number;
	/** The series under the pointer. */
	focus: number | null;
	ink: Rgb;
	/** The series under the pointer is printed in this one. */
	mark: Rgb;
};

/** A slope this many columns wide joins two series, so the row reads as one shore. Never more than half a series. */
const SLOPE = 5;

/** The height at a column: flat over a series, a slope between two of them. */
function shoreAt(heights: ReadonlyArray<number>, x: number, wide: number): number {
	const index = Math.min(heights.length - 1, Math.floor(x / wide));
	const here = heights[index] ?? 0;
	const slope = Math.min(SLOPE, wide / 2);
	const into = x - index * wide;
	const beside = into < slope ? heights[index - 1] : into > wide - slope ? heights[index + 1] : undefined;
	if (beside === undefined) return here;
	const near = into < slope ? into : wide - into;
	return here + (beside - here) * 0.5 * (1 - near / slope);
}

/**
 * One frame of the shelf's ribbon: the progress of every series as a shore of dithered ink, dense at the foot, with a slow swell on it.
 *
 * @example
 * ```ts
 * paintRibbon(image, { heights: [1, 0.6, 0.1], time: 2, focus: null, ink: [200, 60, 50], mark: [30, 30, 30] });
 * ```
 */
export function paintRibbon(image: ImageData, { heights, time, focus, ink, mark }: RibbonFrame): void {
	const { width: cols, height: rows } = image;
	image.data.fill(0);
	if (heights.length === 0) return;
	const wide = cols / heights.length;
	for (let x = 0; x < cols; x++) {
		const color = focus !== null && Math.floor(x / wide) === focus ? mark : ink;
		const swell = Math.sin(x * 0.09 + time * 0.9) * 0.7 + Math.sin(x * 0.037 - time * 0.5) * 0.7;
		const high = Math.max(1, shoreAt(heights, x, wide) * (rows - 3) + swell);
		for (let y = 0; y < rows; y++) {
			const up = rows - y;
			if (up > high) {
				// The bed the shore is measured against.
				if (ditherAt(x, y) < 0.05) putCell(image, x, y, ink, 90);
				continue;
			}
			const depth = 1 - up / high;
			if (high - up < 1 || 0.24 + depth * 0.62 >= ditherAt(x, y)) putCell(image, x, y, color, 235);
		}
	}
}
