import { ditherAt, putCell, type Rgb } from "@/components/ui/dither/dither.ts";

type TideFrame = {
	/** Seconds since it started. */
	time: number;
	/** 0 to 1: how high the water stands. */
	level: number;
	ink: Rgb;
	/** Cards side by side do not swell together. */
	phase: number;
};

const FOAM: Rgb = [255, 255, 255];

/**
 * One frame of ink rising over a cover, in ordered dither: a line of foam on two crossing swells, thin ink under it and thicker the deeper
 * it goes. Where there is no ink the cover shows through, also at the bottom.
 *
 * @example
 * ```ts
 * paintTide(image, { time: 1.4, level: 0.4, ink: [40, 90, 120], phase: 0 });
 * ```
 */
export function paintTide(image: ImageData, { time, level, ink, phase }: TideFrame): void {
	const { width: cols, height: rows } = image;
	const still = rows * (1 - level);
	image.data.fill(0);
	for (let x = 0; x < cols; x++) {
		const along = (x / Math.max(1, cols)) * Math.PI * 2;
		const top = still + Math.sin(along * 1.3 + time * 1.5 + phase) * 1.8 + Math.sin(along * 2.6 - time * 1.05 + phase * 2) * 1.1;
		for (let y = Math.max(0, Math.floor(top)); y < rows; y++) {
			const depth = y - top;
			if (depth < 1.3) putCell(image, x, y, FOAM, 225);
			else if (0.42 + 0.4 * (depth / rows) >= ditherAt(x, y)) putCell(image, x, y, ink, 225);
		}
	}
}
