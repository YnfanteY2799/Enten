import { ditherAt, putCell, type Rgb } from "@/components/ui/dither/dither.ts";

/** How long a wave takes over the shelf, in seconds. */
export const WAVE_SECONDS = 0.8;

/** Where a wave starts, and how far it goes, in CSS pixels. `back`: it runs home, as when a choice is taken off. */
export type WaveRun = { x: number; y: number; far: number; back: boolean };

/** How far along a wave is, 0 to 1, after a share of its time: quick first. */
const eased = (share: number): number => 1 - (1 - share) ** 2;

/** When the wave comes by a place, in seconds. */
export function waveDelay(x: number, y: number, { x: fromX, y: fromY, far, back }: WaveRun): number {
	const share = Math.min(1, Math.hypot(x - fromX, y - fromY) / far);
	return (1 - Math.sqrt(1 - (back ? 1 - share : share))) * WAVE_SECONDS;
}

/**
 * Paints a wave that goes out over the shelf from the choice you pressed, in ordered dither: a broken line of foam, and a little ink behind it.
 * It is thin, because the names under it have to stay readable.
 *
 * @example
 * ```ts
 * paintWave(image, { share: 0.4, cell: 4, run, ink, foam });
 * ```
 */
export function paintWave(image: ImageData, { share, cell, run, ink, foam }: { share: number; cell: number; run: WaveRun; ink: Rgb; foam: Rgb }): void {
	const { width: cols, height: rows } = image;
	const [x, y, far] = [run.x / cell, run.y / cell, run.far / cell];
	const front = (run.back ? 1 - eased(share) : eased(share)) * (far + 8);
	const fade = 1 - share ** 3;
	image.data.fill(0);
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			const [dx, dy] = [col - x, row - y];
			const distance = Math.hypot(dx, dy);
			const behind = (front + Math.sin(dx * 0.09 + dy * 0.05) * 2.2 - distance) * (run.back ? -1 : 1);
			if (behind < 0 || behind > 26) continue;
			if (behind < 1.4) {
				if (0.72 * fade > ditherAt(col, row)) putCell(image, col, row, foam, 215);
				continue;
			}
			if (0.66 * Math.exp(-behind / 6) * fade > ditherAt(col, row)) putCell(image, col, row, ink, 215);
		}
	}
}
