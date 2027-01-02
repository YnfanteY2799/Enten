import { ditherAt, putCell, scatter, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";

/**
 * What a source's lane shows.
 * `asking`: still out, the ink runs. `answered`: solid up to its time. `failed`: ink that ran dry.
 * `usual`: before any search, a pale line up to how long it usually takes. `none`: nothing known, only the dotted bed.
 */
export type LaneInk = "asking" | "answered" | "failed" | "usual" | "none";

type AnswerLine = {
	/** 0 to 1 of the shared time scale. */
	fraction: number;
	ink: LaneInk;
	/** Seconds the lane has been drawn, for the waves. */
	time: number;
	color: Rgb;
	/** The dry bed under the whole scale. */
	paper: Rgb;
};

/** Cells over which a running line thins out behind its edge. */
const FADE = 14;
/** Cells ahead of a running edge where loose ink still flies. */
const SPRAY = 22;
/** Columns of solid ink that mark where a source answered: the tick you read the time from. */
const CAP = 2;
/** How much of a `usual` line takes ink: enough to read, clearly lighter than a real answer. */
const USUAL = 0.45;
/** How much of the track takes the paper ink: a groove to read the scale against, not a dashed line. */
const GROOVE = 0.38;

/** A slow swell along a lane, -1 to 1, towards the time it ends at. */
function drift(x: number, y: number, time: number): number {
	return 0.6 * Math.sin(x * 0.09 + y * 0.25 - time * 1.1) + 0.4 * Math.sin(x * 0.037 - time * 0.6);
}

/** Corner cells left out at the line's ends, so it ends round. */
function cornerCut(y: number, rows: number): number {
	const off = Math.min(y, rows - 1 - y);
	return off === 0 ? 2 : off === 1 ? 1 : 0;
}

/** How strong the ink is at cell `x` of a lane that reaches `edge`. Zero leaves the cell to the bed. */
function strengthAt(ink: LaneInk, x: number, y: number, edge: number, time: number): number {
	switch (ink) {
		case "asking": {
			const wave = 0.5 * Math.sin(x * 0.19 + y * 0.6 - time * 3.4) + 0.5 * Math.sin(x * 0.06 - time * 1.9);
			return smoothstep(0, Math.min(FADE, edge * 0.6), edge - x + wave * 3);
		}
		case "answered":
			return 1;
		case "failed":
			// The ink runs dry along the way: half density at the start, a quarter at the end.
			return 0.5 - 0.25 * (x / Math.max(1, edge)) + 0.1 * drift(x, y, time);
		case "usual":
			return USUAL + 0.22 * drift(x, y, time);
		case "none":
			return 0;
	}
}

/**
 * One frame of a source's answer lane in ordered-dither ink, the same print as the Downloads river and progress lines.
 *
 * How: each cell gets an ink strength from 0 to 1 and the fixed Bayer matrix decides whether it takes it, so the ink can move while the
 * pattern stands still. A settled lane (answered, failed, usual) ends in a solid tick at its time, which never moves. An answered one stays
 * solid too: only a paler sheen drifts along it.
 *
 * @example
 * ```ts
 * paintAnswerLine(image, { fraction: 0.4, ink: "answered", time: 0, color: [200, 60, 50], paper: [40, 30, 30] });
 * ```
 */
export function paintAnswerLine(image: ImageData, { fraction, ink, time, color, paper }: AnswerLine): void {
	const { width: cols, height: rows } = image;
	const edge = ink === "none" ? 0 : Math.max(CAP + 1, Math.min(cols, Math.round(fraction * cols)));
	const settled = ink !== "asking";

	image.data.fill(0);
	for (let y = 0; y < rows; y++) {
		const cut = cornerCut(y, rows);
		for (let x = cut; x < cols - cut; x++) {
			const threshold = ditherAt(x, y);
			if (x < edge) {
				if (settled && x >= edge - CAP) {
					putCell(image, x, y, color, 255);
					continue;
				}
				const strength = strengthAt(ink, x, y, edge, time);
				if (strength >= threshold) {
					const sheen = ink === "answered" && 0.45 * drift(x, y, time) >= threshold;
					putCell(image, x, y, color, ink === "usual" || sheen ? 200 : 255);
					continue;
				}
			} else if (ink === "asking" && x < edge + SPRAY) {
				const reach = 1 - (x - edge) / SPRAY;
				if (scatter(Math.floor(x - time * 8) * 13 + y * 71) < reach * reach * 0.3) {
					putCell(image, x, y, color, 200);
					continue;
				}
			}
			if (threshold < GROOVE + 0.16 * drift(x, y, time)) putCell(image, x, y, paper, 46);
		}
	}
}

type Wash = {
	/** Seconds since it started, for the slow swell. Zero keeps it still. */
	time: number;
	color: Rgb;
	/** How much ink, 0 to 1: more while sources are out. */
	strength: number;
};

/**
 * The band of ink along the top edge of a card: solid at the edge, thinning to nothing before the title, with two slow swells crossing in it. Same ordered-dither print as the lanes.
 *
 * @example
 * ```ts
 * paintWash(image, { time: 0, color: [200, 60, 50], strength: 0.5 });
 * ```
 */
export function paintWash(image: ImageData, { time, color, strength }: Wash): void {
	const { width: cols, height: rows } = image;
	image.data.fill(0);
	for (let y = 0; y < rows; y++) {
		const down = (1 - y / rows) ** 1.6;
		for (let x = 0; x < cols; x++) {
			const swell = 0.64 + 0.22 * Math.sin(x * 0.07 - y * 0.5 + time * 0.9) + 0.2 * Math.sin(x * 0.026 + y * 0.2 - time * 0.55);
			if (down * swell * strength >= ditherAt(x, y)) putCell(image, x, y, color, 150);
		}
	}
}

/** Rows over which the edge of `paintShore` thins out, and how far its waves reach. */
const SHORE_FADE = 6;
const SHORE_SWELL = 5;

/**
 * The upper edge of a panel of ink: two slow waves, solid at the foot and thinning out to nothing at the top.
 *
 * Trap: it needs more rows than `SHORE_FADE + SHORE_SWELL`, or its foot is not solid and shows a seam.
 *
 * @example
 * ```ts
 * paintShore(image, { time: 0, color: [40, 20, 20] });
 * ```
 */
export function paintShore(image: ImageData, { time, color }: Omit<Wash, "strength">): void {
	const { width: cols, height: rows } = image;
	image.data.fill(0);
	for (let x = 0; x < cols; x++) {
		const crest = SHORE_SWELL * (0.5 + 0.28 * Math.sin(x * 0.16 - time * 1.5) + 0.22 * Math.sin(x * 0.07 + time * 0.9));
		for (let y = 0; y < rows; y++) if (smoothstep(0, SHORE_FADE, y - crest) >= ditherAt(x, y)) putCell(image, x, y, color, 255);
	}
}

/** Round time-scale tops, in milliseconds. */
const SCALE_STEPS = [1000, 2000, 3000, 4000, 6000, 8000, 10_000, 15_000, 20_000, 30_000] as const;

/**
 * The shared time scale for every lane: the next round number of seconds past the slowest time, with a little air.
 *
 * @example
 * ```ts
 * laneScaleMs(1800); // 2000
 * ```
 */
export function laneScaleMs(longestMs: number): number {
	const wanted = longestMs * 1.1;
	return SCALE_STEPS.find((step) => step >= wanted) ?? SCALE_STEPS[SCALE_STEPS.length - 1];
}

/**
 * Milliseconds as seconds for a label: one decimal under ten seconds.
 *
 * @example
 * ```ts
 * secondsValue(840); // 0.8
 * ```
 */
export function secondsValue(ms: number): number {
	const s = ms / 1000;
	return s < 10 ? Math.max(0.1, Math.round(s * 10) / 10) : Math.round(s);
}
