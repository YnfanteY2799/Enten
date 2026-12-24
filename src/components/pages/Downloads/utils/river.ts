import { BYTES_PER_MB } from "@/utils/functions/helpers.ts";
import { ditherAt, putCell, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";

import type { ThroughputSample } from "@/stores/transfersStore.ts";

/** What the chart shows, left to right. */
export const RIVER_WINDOW_MS = 60_000;

/** The right edge runs this far behind the clock, so the next sample is already known and the line glides instead of jumping. */
export const RIVER_LAG_MS = 1_200;

/** Longer than this without a sample and the engine has nothing to report: the speed is zero, not the last one. */
export const QUIET_AFTER_MS = 3_000;

/** Tops for the scale, in MB/s. */
const SCALE_STEPS = [0.5, 1, 2, 3, 5, 8, 10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000];

/** Cells of spray over the surface. */
const SPRAY = 5;

/** Past "now" there is no data: the wave rolls down to still water over this many cells. */
const ROLL_OUT = 16;

type Series = "downloadBps" | "uploadBps";

/** Where things are on the canvas, in cells. The canvas is the whole card, and the plot is a window in it. */
export type RiverStage = {
	/** A minute ago, and now. */
	left: number;
	right: number;
	/** The top of the scale, and 0 MB/s. */
	top: number;
	zero: number;
	/** From here down the water is solid, and the controls stand on it. */
	deep: number;
};

type RiverFrame = {
	samples: ReadonlyArray<ThroughputSample>;
	stage: RiverStage;
	/** The time at `stage.right`. */
	now: number;
	/** Bytes per second at the top of the scale. */
	scaleBps: number;
	/** How far the current has carried the pattern, in radians. Grows with time, faster when the download is. */
	flow: number;
	download: Rgb;
	upload: Rgb;
	deepWater: Rgb;
	/** The sun or moon over the water: its column, and its light. */
	light: { x: number; color: Rgb } | null;
};

/** The first round step that leaves the peak a little air. */
export function riverScale(peakBps: number): number {
	const mb = (peakBps * 1.05) / BYTES_PER_MB;
	return (SCALE_STEPS.find((step) => step >= mb) ?? Math.ceil(mb / 500) * 500) * BYTES_PER_MB;
}

/** The speed at a moment: eased between its two neighbours, zero where the engine was quiet. */
export function speedAt(samples: ReadonlyArray<ThroughputSample>, at: number, series: Series): number {
	let index = samples.length - 1;
	while (index >= 0 && (samples[index]?.at ?? 0) > at) index--;
	const before = samples[index];
	const after = samples[index + 1];
	if (before === undefined) return 0;
	if (after === undefined || after.at - before.at > QUIET_AFTER_MS) return at - before.at > QUIET_AFTER_MS ? 0 : before[series];
	return before[series] + (after[series] - before[series]) * smoothstep(before.at, Math.max(before.at + 1, after.at), at);
}

/** The height a speed sits at between the top of the scale and zero, in whatever unit those two are in. */
export function riverLevel(bps: number, scaleBps: number, top: number, zero: number): number {
	return zero - Math.min(1, Math.max(0, bps) / scaleBps) * (zero - top);
}

/**
 * Paints one frame of the river, one canvas pixel per dither cell.
 *
 * How: every cell under the surface gets an ink strength (dense at the surface, thinner below, plus two wave trains drifting left with time) and a
 * fixed Bayer matrix turns it into no ink, thin ink or full ink. Under zero the same trick swaps water for deep water until nothing else is left,
 * so the card has no seam between the chart and the controls.
 * Returns the surface row of every column, for whatever floats on it.
 * Trap: between `left` and `right` the surface is the data and stays a solid line. Past `right` it is only water, so it is dotted.
 */
export function paintRiver(image: ImageData, frame: RiverFrame): Float32Array {
	const { samples, stage, now, scaleBps, flow, download, deepWater, light } = frame;
	const { width: cols, height: rows } = image;
	const { left, right, top, zero, deep } = stage;
	const timeAt = (x: number): number => now - ((right - x) / Math.max(1, right - left)) * RIVER_WINDOW_MS;
	const levelNow = riverLevel(speedAt(samples, now, "downloadBps"), scaleBps, top, zero);
	const levelAt = (x: number): number =>
		x <= right
			? riverLevel(speedAt(samples, timeAt(x), "downloadBps"), scaleBps, top, zero)
			: levelNow + (zero - levelNow) * smoothstep(right, right + ROLL_OUT, x);

	// The first stretch under zero stays clear: that is where you see the koi.
	const dusk = zero + (deep - zero) * 0.38;

	const surfaces = new Float32Array(cols);
	image.data.fill(0);
	let last = levelAt(-1);
	for (let x = 0; x < cols; x++) {
		const surface = levelAt(x);
		surfaces[x] = surface;
		const lift = Math.min(1, (zero - surface) / 12);
		const body = Math.max(1, deep - surface);

		for (let y = Math.max(0, Math.floor(surface) - SPRAY); y < rows; y++) {
			const wave = 0.5 * Math.sin(x * 0.15 + y * 0.42 + flow * 1.9) + 0.5 * Math.sin(x * 0.052 - y * 0.2 + flow);
			// Another corner of the matrix decides the depth, so the two patterns do not line up into stripes.
			if (y >= deep || (y > dusk - 4 && smoothstep(dusk, deep, y + wave * 3) >= ditherAt(x + 4, y + 2))) {
				putCell(image, x, y, deepWater, 255);
				continue;
			}
			const depth = (y - surface) / body;
			const strength = depth < 0 ? (0.2 + 0.2 * wave) * (1 + (y - surface) / SPRAY) * lift : 0.74 - 0.52 * depth ** 0.6 + 0.24 * wave;
			const tone = Math.floor(Math.max(0, strength) * 2 + ditherAt(x, y));
			if (tone > 0) putCell(image, x, y, download, tone === 1 ? (y > zero ? 66 : 92) : y > zero ? 128 : 190);
		}

		// Steep steps fill the rows between two columns, so the line never breaks.
		const from = Math.round(Math.min(surface, last));
		const to = Math.round(Math.max(surface, last));
		for (let y = from; y <= to; y++) if (x <= right || ditherAt(x, y) < 0.6) putCell(image, x, y, download, x <= right ? 255 : 150);
		last = surface;
	}

	if (light !== null) paintGlitter(image, stage, light.x, light.color, flow);
	paintSharing(image, frame, timeAt);
	// The tip of the line, where the next second comes in.
	for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) putCell(image, right + x, Math.round(levelNow) + y, download, 255);
	return surfaces;
}

/** The light's path on the water: broken dashes that widen towards the viewer and fade into the deep. Only under zero, off the data. */
function paintGlitter(image: ImageData, { zero, deep }: RiverStage, center: number, color: Rgb, flow: number): void {
	for (let y = zero + 2; y < deep - 2; y += 2) {
		const near = (y - zero) / (deep - zero);
		const reach = 5 + near * 13;
		const sway = Math.sin(y * 0.9 + flow * 1.4) * 3;
		for (let x = Math.floor(center - reach); x <= center + reach; x++) {
			const off = Math.abs(x - center - sway) / reach;
			const spark = (1 - off) * (1 - near * 0.75) + 0.3 * Math.sin(x * 0.7 + y * 2.1 + flow * 2.6);
			if (spark > 0.55) putCell(image, x, y, color, 215);
		}
	}
}

function paintSharing(image: ImageData, { samples, stage, scaleBps, now, upload }: RiverFrame, timeAt: (x: number) => number): void {
	const { left, right, top, zero } = stage;
	const step = Math.floor((now / RIVER_WINDOW_MS) * (right - left));
	for (let x = 0; x <= right; x++) {
		const bps = speedAt(samples, timeAt(x), "uploadBps");
		if (bps <= 0) continue;
		const y = Math.round(riverLevel(bps, scaleBps, top, zero));
		// A row of bare paper on each side keeps the dashes apart from the water's own colour.
		putCell(image, x, y - 1, upload, 0);
		putCell(image, x, y + 1, upload, 0);
		putCell(image, x, y, upload, (x + step) % 6 < 4 ? 255 : 0);
	}
}
