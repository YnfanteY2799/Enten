import { ditherAt, putCell, scatter, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";

/** Cells the ink needs to thin out from solid to nothing, behind its edge. */
const FADE = 30;

/** Cells ahead of the edge where loose ink still drifts. */
const SPRAY = 34;

/** How dense ink that does not move is. Half the cells: it rests behind the lines that are arriving. */
const REST = 0.5;

/** The first drop of ink. Any shorter and the first few percent look like nothing has started. */
const FIRST_DROP = 12;

export type InkMotion =
	/** Arriving: the ink runs towards its edge. */
	| "flow"
	/** Being checked, or still looking for the files: a band of light passes over the line. */
	| "scan"
	/** Paused, queued or stopped. */
	| "still";

type InkLine = {
	/** 0 to 1. */
	fraction: number;
	motion: InkMotion;
	/** Seconds the ink has been running. */
	time: number;
	ink: Rgb;
	/** The dry part of the line. */
	paper: Rgb;
};

/** How far from the end the corner cells are left out, so the line ends round. */
function cornerCut(y: number, rows: number): number {
	const off = Math.min(y, rows - 1 - y);
	return off === 0 ? 3 : off === 1 ? 1 : 0;
}

/**
 * One frame of a progress line in ordered-dither ink: solid where the download is, breaking up into loose cells at its edge, and a faint dotted
 * bed for what is still to come.
 *
 * How: every cell gets an ink strength between 0 and 1, and the fixed Bayer matrix decides whether it takes the ink. Two waves run through the
 * strength, so the ink moves and the pattern stands still. The same way the river in the hero is drawn.
 */
export function paintInkLine(image: ImageData, { fraction, motion, time, ink, paper }: InkLine): void {
	const { width: cols, height: rows } = image;
	const full = fraction >= 1;
	const density = motion === "still" && !full ? REST : 1;
	const edge = fraction <= 0 ? 0 : Math.max(FIRST_DROP, fraction * cols);
	// The ink thins out over a third of what is there at most, or a short line would be all edge.
	const fade = Math.min(FADE, edge * 0.6);
	const band = ((time * 0.42) % 1.5) * cols - cols * 0.25;

	image.data.fill(0);
	for (let y = 0; y < rows; y++) {
		const cut = cornerCut(y, rows);
		for (let x = cut; x < cols - cut; x++) {
			const threshold = ditherAt(x, y);
			const wave = 0.5 * Math.sin(x * 0.15 + y * 0.55 - time * 3.1) + 0.5 * Math.sin(x * 0.052 - y * 0.3 - time * 1.7);
			const light = motion === "scan" ? Math.max(0, 1 - Math.abs(x - band) / (cols * 0.13)) : 0;

			if (x < edge) {
				const strength = full ? 1 : smoothstep(0, fade, edge - x + wave * 5) * density;
				if (strength >= threshold) {
					// The crest of the wave carries less ink: that is what you see moving inside the solid part.
					const thin = motion === "still" ? 0 : smoothstep(0.1, 1, wave) * 0.75 + light;
					putCell(image, x, y, ink, thin > threshold ? 150 : 255);
					continue;
				}
			} else if (motion === "flow" && x < edge + SPRAY) {
				const reach = 1 - (x - edge) / SPRAY;
				const drift = scatter(Math.floor(x - time * 9) * 13 + y * 71);
				if (drift < reach * reach * 0.34) {
					putCell(image, x, y, ink, 210);
					continue;
				}
			}
			if (light * 0.7 > threshold) putCell(image, x, y, ink, 150);
			else if (threshold < 0.2) putCell(image, x, y, paper, 64);
		}
	}
}
