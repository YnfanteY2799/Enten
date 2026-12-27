import { ditherAt, putCell, smoothstep, type Rgb } from "./dither.ts";

type MistFrame = {
	ink: Rgb;
	/** Opacity of the ink, 0 to 255. Low: words stand on it. */
	tone: number;
};

/** Long flat bands of mist: their height (share of the picture), thickness, and how they swing along it. */
const BANDS = [
	{ at: 0.1, thick: 0.1, wave: 0.013, phase: 0.4, weight: 0.4 },
	{ at: 0.34, thick: 0.05, wave: 0.017, phase: 2.1, weight: 0.3 },
	{ at: 0.62, thick: 0.05, wave: 0.011, phase: 4.6, weight: 0.24 },
] as const;

/**
 * Paints mist for behind a whole page, in ordered dither: flat bands that gather at the right and left edges, and still water at the foot. The middle
 * stays nearly clear, because the page's words stand there.
 *
 * @example
 * ```ts
 * paintMist(image, { ink: [232, 93, 68], tone: 34 });
 * ```
 */
export function paintMist(image: ImageData, { ink, tone }: MistFrame): void {
	const { width: cols, height: rows } = image;
	image.data.fill(0);
	for (let y = 0; y < rows; y++) {
		const height = y / rows;
		const water = 0.52 * smoothstep(0.72, 1.04, height);
		for (let x = 0; x < cols; x++) {
			const side = Math.abs((x / cols) * 2 - 1);
			const edge = 0.16 + 0.84 * smoothstep(0.35, 1, side);
			let strength = water * (0.62 + 0.38 * edge) + 0.12 * water * Math.sin(y * 0.55 + Math.sin(x * 0.05) * 1.6);
			for (const { at, thick, wave, phase, weight } of BANDS) {
				const core = 1 - Math.abs(height - at) / thick;
				if (core > 0) strength += weight * Math.min(1, core * 1.6) * smoothstep(-0.2, 0.9, Math.sin(x * wave + phase)) * edge;
			}
			if (strength > ditherAt(x, y)) putCell(image, x, y, ink, tone);
		}
	}
}
