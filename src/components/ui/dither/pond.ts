import { ditherAt, putCell, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";

type PondFrame = {
	/** Row of the water's surface. Everything above belongs to the sky. */
	horizon: number;
	/** Column where the text column ends: the water is quiet before it, so small text over it stays easy to read. */
	quietTo: number;
	/** The palette's own ink. */
	ink: Rgb;
	/** The sun or moon's path on the water: its column, and its light. `null` keeps the water dark. */
	glitter: { x: number; color: Rgb } | null;
	/** Seconds. The ripples drift slowly with it. */
	time: number;
	/** Opacity of the two ink tones, 0 to 255. */
	tones: readonly [thin: number, full: number];
};

/** How much ink is left in the quiet part of the water. */
const QUIET = 0.3;

/**
 * Paints still water under the sky, over what the sky left: long flat ripples that thicken towards the viewer, a dotted shoreline, and the light's
 * broken path across it. The same print as the Downloads river, without a current, since nothing here is measured.
 *
 * How: each cell gets an ink strength and the fixed Bayer matrix turns it into no ink, thin ink or full ink, so the ripples move and the
 * pattern stands still.
 *
 * @example
 * ```ts
 * paintSky(image, sky);
 * paintPond(image, { horizon: 120, quietTo: 260, ink, glitter: { x: 400, color }, time, tones: [26, 52] });
 * ```
 */
export function paintPond(image: ImageData, { horizon, quietTo, ink, glitter, time, tones }: PondFrame): void {
	const { width: cols, height: rows } = image;
	const top = Math.max(0, Math.round(horizon));
	const depth = Math.max(1, rows - top);
	// How much ink a column takes. The same for every row, so it is worked out once and not for each cell.
	const quiet = new Float32Array(cols);
	for (let x = 0; x < cols; x++) quiet[x] = QUIET + (1 - QUIET) * smoothstep(quietTo - 14, quietTo + 14, x);

	for (let y = top; y < rows; y++) {
		const near = (y - top) / depth;
		for (let x = 0; x < cols; x++) {
			const presence = quiet[x] ?? 1;
			// The shoreline: a dotted line, then the first rows of open water.
			if (y === top) {
				if (ditherAt(x, y) < 0.55 * presence) putCell(image, x, y, ink, tones[1]);
				continue;
			}
			// Flat ripples that sway a little along their length and slide apart slowly.
			const ripple = 0.5 * Math.sin(x * 0.08 + Math.sin(y * 1.7) * 2.2 + time * 0.45) + 0.5 * Math.sin(x * 0.031 - y * 0.62 - time * 0.28);
			const strength = (0.12 + 0.5 * near ** 0.8 + 0.24 * ripple) * presence;
			const tone = Math.floor(Math.max(0, strength) * 1.7 + ditherAt(x + 5, y + 3));
			if (tone > 0) putCell(image, x, y, ink, tone === 1 ? tones[0] : tones[1]);
		}
	}

	if (glitter !== null) paintGlitter(image, top, rows, glitter.x, glitter.color, time);
}

/** The light's path on the water: broken dashes that widen towards the viewer and thin out into the deep. */
function paintGlitter(image: ImageData, top: number, rows: number, center: number, color: Rgb, time: number): void {
	for (let y = top + 2; y < rows - 1; y += 2) {
		const near = (y - top) / Math.max(1, rows - top);
		const reach = 4 + near * 14;
		const sway = Math.sin(y * 0.9 + time * 0.9) * 3;
		for (let x = Math.floor(center - reach); x <= center + reach; x++) {
			const off = Math.abs(x - center - sway) / reach;
			const spark = (1 - off) * (1 - near * 0.6) + 0.3 * Math.sin(x * 0.7 + y * 2.1 + time * 1.7);
			if (spark > 0.55) putCell(image, x, y, color, 200);
		}
	}
}
