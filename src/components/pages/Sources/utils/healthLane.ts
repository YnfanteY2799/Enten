import { ditherAt, putCell, type Rgb } from "@/components/ui/dither/dither.ts";

import type { HealthCheck } from "@/api/Sources/index.ts";

/** One check in a lane: `null` before the source was ever checked that far back, `0` when it did not answer, else how fast it was (0 to 1). */
export type LaneSlot = number | null;

type HealthLaneFrame = {
	/** Oldest first, newest last, always `LANE_SLOTS` long. */
	slots: ReadonlyArray<LaneSlot>;
	/** The mode's ink, for checks that answered. */
	ink: Rgb;
	/** Checks that got no answer. */
	fail: Rgb;
	/** The dry bed and a rested source's ink. */
	paper: Rgb;
	/** A rested source prints in paper, at half strength: its history still reads, it just is not asked. */
	resting: boolean;
	/** A check is out right now: the newest slot pulses. */
	checking: boolean;
	/** Seconds, for the slow shimmer and the pulse. */
	time: number;
};

/** The backend keeps this many checks per source (`sources/health.rs`). */
export const LANE_SLOTS = 24;

/** The shortest bar an answer gets, as a share of the lane, so a slow answer still reads as an answer and not as a gap. */
const FLOOR = 0.3;
/** How much the ink thins from a bar's foot to its top. */
const THIN = 0.35;
/** A check that got no answer has no bar, only a dry mark this many cells tall at its foot: a shape, so it reads in a red palette too. */
const DRY = 2;
/** How much of the bed takes the paper ink. */
const GROOVE = 0.42;

/** Ink strength of one cell of an answered bar that is `height` cells tall, `fromFoot` cells up from its foot. */
function barStrength(fromFoot: number, height: number, x: number, time: number): number {
	if (fromFoot >= height) return 0;
	const shimmer = 0.05 * Math.sin(x * 0.45 - time * 1.3 + fromFoot * 0.7);
	return 1 - THIN * (fromFoot / Math.max(1, height - 1)) + shimmer;
}

/**
 * One frame of a source's health lane in ordered-dither ink: its last 24 checks side by side, oldest on the left. An answer is a bar that
 * stands taller the faster it came, a missed check is no bar at all but a low dry mark, and a check that never happened leaves only the
 * dotted bed.
 *
 * Why taller is faster: it reads the same way as the spark on the source's row, where a tall bar is a good one.
 * How: each cell gets an ink strength and the fixed Bayer matrix decides whether it takes it, so the shimmer moves while the pattern stands still.
 *
 * @example
 * ```ts
 * paintHealthLane(image, { slots, ink, fail, paper, resting: false, checking: false, time: 0 });
 * ```
 */
export function paintHealthLane(image: ImageData, { slots, ink, fail, paper, resting, checking, time }: HealthLaneFrame): void {
	const { width: cols, height: rows } = image;
	const count = slots.length;
	const slotWidth = cols / count;
	const gap = slotWidth >= 3 ? 1 : 0;
	const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 5.5));

	image.data.fill(0);
	for (let index = 0; index < count; index++) {
		const from = Math.round(index * slotWidth);
		const to = Math.round((index + 1) * slotWidth) - gap;
		const value = slots[index] ?? null;
		const newest = index === count - 1;

		for (let x = from; x < to; x++) {
			for (let y = 0; y < rows; y++) {
				const threshold = ditherAt(x, y);
				const fromFoot = rows - 1 - y;

				if (newest && checking) {
					if (threshold < (1 - THIN * (fromFoot / (rows - 1))) * pulse) putCell(image, x, y, ink, 255);
					continue;
				}
				if (value === null) {
					if (fromFoot === 0 && threshold < GROOVE) putCell(image, x, y, paper, 90);
					continue;
				}
				if (value === 0) {
					// Every other cell of the foot, inset from the slot's edges: a short dotted dash where a bar should stand.
					const inset = x > from && x < to - 1;
					if (fromFoot < DRY && inset && (x + fromFoot) % 2 === 0) putCell(image, x, y, resting ? paper : fail, resting ? 150 : 255);
					continue;
				}
				const height = Math.max(2, Math.round(rows * (FLOOR + (1 - FLOOR) * value)));
				const strength = barStrength(fromFoot, height, x, time) * (resting ? 0.6 : 1);
				if (threshold < strength) putCell(image, x, y, resting ? paper : ink, resting ? 150 : 255);
				else if (fromFoot === 0 && threshold < GROOVE) putCell(image, x, y, paper, 90);
			}
		}
	}
}

/**
 * The lane's slots from a `sources_health` row: its heights, newest last, with the part never checked set to `null`.
 *
 * Trap: the backend pads a short history with zeros, and a zero is also a missed check, so only `checkCount` can tell them apart.
 *
 * @example
 * ```ts
 * laneSlots([0, 0, 0.8, 0.9], 2); // [null × 22, 0.8, 0.9]
 * ```
 */
export function laneSlots(history: ReadonlyArray<number> | undefined, checkCount: number | undefined): Array<LaneSlot> {
	const heights = (history ?? []).slice(-LANE_SLOTS);
	const real = Math.min(heights.length, checkCount ?? heights.length);
	const known = heights.slice(heights.length - real).map((height) => Math.min(1, Math.max(0, height)));
	return [...Array<LaneSlot>(LANE_SLOTS - known.length).fill(null), ...known];
}

/** The stored check behind each slot, lined up from the newest end; `null` before the first and where the backend sent none. */
export function slotChecks(slots: ReadonlyArray<number | null>, checks: ReadonlyArray<HealthCheck> | undefined): Array<HealthCheck | null> {
	const list = checks ?? [];
	return slots.map((slot, index) => (slot === null ? null : (list[list.length - (slots.length - index)] ?? null)));
}
