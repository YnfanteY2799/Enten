import { ditherAt, putCell, scatter, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";

/**
 * From the ground of the water to its foam.
 * Why not the ink of the mode: in a red palette it was lava.
 */
const DEEP: Rgb = [9, 36, 48];
const SEA: Rgb = [47, 138, 150];
const FOAM: Rgb = [228, 246, 242];

type TideFrame = {
	/** Seconds. */
	time: number;
	/** The row of the surface when it is flat. It may be over the edge. */
	top: number;
	/** How light each cell of the cover is, 0 to 255. `null`: it cannot be read, and the water is plain. */
	light: Uint8Array | null;
	seed: number;
	/** 0 to 1, and the column of the pointer. */
	stir: number;
	pointer: number;
};

/** What a cover that cannot be read is taken for. */
const PLAIN = 0.4;
const BUBBLES = 4;

/** A colour as one number, as a canvas keeps it: red comes first in memory. */
function pixel([r, g, b]: Rgb): number {
	return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

function swell(x: number, { time, seed, stir, pointer }: TideFrame): number {
	const far = Math.abs(x - pointer);
	const wave = Math.sin(x * 0.085 + time * 1.3 + seed) * 1.5 + Math.sin(x * 0.19 - time * 1.7 + seed * 2) * 0.8;
	return wave + stir * 2.2 * Math.sin(far * 0.32 - time * 6) * Math.exp(-far * 0.05);
}

/**
 * One frame of *Tide*: a cover that stands in water, and what is under it printed in ordered dither, in three tones of the sea. The print
 * bends with the waves and gets darker with the depth, bands of light run through it, and foam lies on top. Over the water nothing is drawn.
 *
 * @example
 * ```ts
 * paintTideInk(image, { time: 1.4, top: 60, light, seed: 3, stir: 0, pointer: 0 });
 * ```
 */
export function paintTideInk(image: ImageData, frame: TideFrame): void {
	const { width: cols, height: rows } = image;
	const { time, top, light, seed } = frame;
	const surface = Float32Array.from({ length: cols }, (_, x) => top + swell(x, frame));
	// Fifty cards of ten thousand cells, many times a second: whole pixels at once, and no sine for a cell. The bands are two waves crossing, and
	// sin(a + b) = sin a cos b + cos a sin b takes them apart into columns and rows.
	const cells = new Uint32Array(image.data.buffer);
	const [deep, sea, foam] = [pixel(DEEP), pixel(SEA), pixel(FOAM)];
	const [sin1, cos1, sin2, cos2] = [Math.sin, Math.cos, Math.sin, Math.cos].map((wave, index) =>
		Float32Array.from({ length: cols }, (_, x) => wave(index < 2 ? x * 0.11 + time * 0.55 + seed : x * 0.047 - time * 0.4)),
	) as [Float32Array, Float32Array, Float32Array, Float32Array];
	cells.fill(0);

	for (let y = Math.max(0, Math.floor(top - 6)); y < rows; y++) {
		// Whole cells: the print steps to the side, it does not blur.
		const bend = Math.round(Math.sin(y * 0.17 + time * 1.5 + seed) * 1.5 + Math.sin(y * 0.41 - time * 2.1) * 0.8);
		const [rowSin1, rowCos1, rowSin2, rowCos2] = [Math.sin(y * 0.055), Math.cos(y * 0.055), Math.sin(y * -0.03), Math.cos(y * -0.03)];
		const row = y * cols;
		for (let x = 0; x < cols; x++) {
			const down = y - (surface[x] ?? top);
			if (down < 0) continue;
			// Foam with its shadow under it, so that it is seen on a light cover too.
			if (down < 2.2) {
				cells[row + x] = down < 1.2 ? foam : deep;
				continue;
			}
			const from = Math.min(cols - 1, Math.max(0, x + bend));
			const print = light ? (light[row + from] ?? 0) / 255 : PLAIN;
			const sunk = down / rows;
			const band = ((sin1[x] ?? 0) * rowCos1 + (cos1[x] ?? 0) * rowSin1) * ((sin2[x] ?? 0) * rowCos2 + (cos2[x] ?? 0) * rowSin2);
			const under = down < 9 ? 0.3 * (1 - smoothstep(1, 9, down)) : 0;
			const tone = 0.1 + print * (0.92 - 0.34 * sunk) + band * 0.13 * (1 - sunk) + under;
			const dot = ditherAt(x, y);
			// The lower half of the tones is between the ground and the sea, the upper one between the sea and the foam.
			if (tone < 0.5) cells[row + x] = tone * 2 > dot ? sea : deep;
			else cells[row + x] = tone * 2 - 1 > dot ? foam : sea;
		}
	}

	for (let index = 0; index < BUBBLES; index++) {
		const way = time * (0.1 + 0.07 * scatter(seed + index)) + scatter(seed * 3 + index);
		const x = Math.round(cols * (0.1 + 0.8 * scatter(seed + index * 7 + Math.floor(way))) + Math.sin(time * 2.4 + index * 2));
		const y = Math.round(rows - (way % 1) * (rows - Math.max(0, top)));
		if (y < (surface[x] ?? top) + 3) continue;
		for (const [dx, dy] of [
			[0, -1],
			[-1, 0],
			[1, 0],
			[0, 1],
		] as const)
			putCell(image, x + dx, y + dy, FOAM, 255);
	}
}
