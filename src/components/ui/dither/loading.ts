import { ditherAt, putCell, type Rgb } from "./dither.ts";

type LoadingFrame = {
	/** Seconds since it started. Zero holds the sweep where it is (reduced motion). */
	time: number;
	color: Rgb;
	/** 0 to 1: where this card's sweep starts, so cards side by side do not pulse together. */
	phase: number;
};

/** Seconds a sweep takes to cross the card, plus a pause before the next one. */
const PERIOD = 1.8;

/**
 * One frame of a loading placeholder in ordered-dither ink: a faint bed with a denser band sweeping across it from the top left.
 *
 * @example
 * ```ts
 * paintLoading(image, { time: 0.4, color: [200, 60, 50], phase: 0.25 });
 * ```
 */
export function paintLoading(image: ImageData, { time, color, phase }: LoadingFrame): void {
	const { width: cols, height: rows } = image;
	// The band runs from just before the card to just past it, then waits off the edge for a moment.
	const at = (((time / PERIOD + phase) % 1) + 1) % 1;
	const sweep = at * 1.6 - 0.3;
	image.data.fill(0);
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			const along = (x / Math.max(1, cols)) * 0.6 + (y / Math.max(1, rows)) * 0.4;
			const band = Math.exp(-(((along - sweep) / 0.13) ** 2)) * 0.42;
			const bed = 0.14 + 0.1 * (y / Math.max(1, rows));
			if (bed + band >= ditherAt(x, y)) putCell(image, x, y, color, 120);
		}
	}
}
