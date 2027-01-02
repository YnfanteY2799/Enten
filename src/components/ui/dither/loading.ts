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

type FrameFrame = {
	/** Seconds since it started. Zero holds the running ink where it is (reduced motion). */
	time: number;
	/** The quiet border. */
	paper: Rgb;
	/** The ink that runs around it while something loads. */
	ink: Rgb;
	/** Corner radius, in cells. */
	radius: number;
	/** Something is loading: ink runs around the edge. */
	running: boolean;
};

/** Cells deep the border is drawn. */
const EDGE = 2;
/** How much of the way round the running ink's tail reaches. */
const TAIL = 0.32;
/** Swells of the border at rest, round the whole card. */
const SWELLS = 3;

/**
 * One frame of a card's dithered border along a rounded rectangle. At rest the dots swell and thin out slowly as they go round, with a
 * little ink at the top of each swell. While `running`, one run of full ink goes round with a fading tail: whatever the card holds loads.
 *
 * How: a signed distance to the rounded rectangle picks the cells of the edge; the angle round the centre, measured on a square of the card's
 * own proportions, says how far round each cell is.
 *
 * @example
 * ```ts
 * paintFrame(image, { time: 1.2, paper: [40, 30, 30], ink: [200, 60, 50], radius: 11, running: true });
 * ```
 */
export function paintFrame(image: ImageData, { time, paper, ink, radius, running }: FrameFrame): void {
	const { width: cols, height: rows } = image;
	const halfW = cols / 2;
	const halfH = rows / 2;
	const r = Math.min(radius, halfW, halfH);
	const head = (((time * 0.42) % 1) + 1) % 1;
	// Between the corners only the first and the last rows hold border: the inside of the card is stepped over.
	const corner = Math.max(EDGE, Math.ceil(r));
	image.data.fill(0);
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			if (x === corner && y >= EDGE && y < rows - EDGE) x = Math.max(x, cols - corner);
			const px = x + 0.5 - halfW;
			const py = y + 0.5 - halfH;
			const qx = Math.abs(px) - (halfW - r);
			const qy = Math.abs(py) - (halfH - r);
			const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
			if (outside > 0 || outside < -EDGE) continue;
			const threshold = ditherAt(x, y);
			const round = (Math.atan2(py / halfH, px / halfW) / (2 * Math.PI) + 1) % 1;
			if (running) {
				const behind = (((head - round) % 1) + 1) % 1;
				const strength = behind < TAIL ? 1 - behind / TAIL : 0;
				if (strength * strength >= threshold) {
					putCell(image, x, y, ink, 235);
					continue;
				}
			}
			const swell = running ? 0 : Math.sin(2 * Math.PI * (round * SWELLS - time * 0.16));
			if (swell > 0 && swell * swell * 0.5 >= threshold) putCell(image, x, y, ink, 190);
			else if (threshold < 0.42 + swell * 0.2) putCell(image, x, y, paper, 70);
		}
	}
}
