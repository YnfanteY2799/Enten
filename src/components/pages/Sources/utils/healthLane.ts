import { ditherAt, putCell, type Rgb } from "@/components/ui/dither/dither.ts";

import { HEALTH_RING } from "./index.ts";

import type { HealthCheck, SourceHealthSnapshot } from "@/api/Sources/index.ts";

/** One check in a lane: `null` before the source was ever checked that far back, `0` when it did not answer, else how fast it was (0 to 1). */
export type LaneSlot = number | null;

type HealthLaneFrame = {
	/** How high each check stands (`laneLevels`), oldest first, newest last, always `LANE_SLOTS` long. */
	levels: ReadonlyArray<LaneSlot>;
	/** Which checks answered slowly: they print in `slowInk`. */
	slow: ReadonlyArray<boolean>;
	/** The mode's ink, for checks that answered. */
	ink: Rgb;
	/** Checks that answered slowly. */
	slowInk: Rgb;
	/** Checks that got no answer. */
	fail: Rgb;
	/** The dry bed and a rested source's ink. */
	paper: Rgb;
	/** A rested source prints in paper, at half strength: its history still reads, it just is not asked. */
	resting: boolean;
	/** A check is out right now: the newest end rises and falls. */
	checking: boolean;
	/** The check under the pointer or the keyboard: a mark stands on the ribbon there. */
	focus: number | null;
	/** Seconds, for the moving surface and the pulse. */
	time: number;
};

/** A lane draws every check the backend keeps per source (`sources/health.rs`). */
export const LANE_SLOTS = HEALTH_RING;

/** An answer this fast or faster stands full height. */
const FASTEST_MS = 100;
/** An answer this slow or slower stands at the floor. */
const SLOWEST_MS = 3000;
/** The lowest an answer stands, as a share of the lane, so a slow answer still reads as an answer and not as a gap. */
const FLOOR = 0.14;
/** From here an answer counts as slow, as a source whose typical answer is this slow does (`sources/health.rs`). */
export const SLOW_MS = 600;
/** A check that got no answer leaves a dry mark this many cells tall at its foot: a shape, so it reads in a red palette too. */
const DRY = 2;
/** How much of the bed takes the paper ink. */
const GROOVE = 0.42;
/** How much of a slot around a missed check the dry mark covers, either side of its middle. */
const DRY_REACH = 0.36;
/** …and at least this much of a column, so a lone miss shows where a check is narrower than a cell. */
const DRY_MIN_COLUMN = 0.75;

/**
 * How high an answer stands: on a log scale between `FASTEST_MS` and `SLOWEST_MS`, so 200 ms and 1 s look as different as they feel, and
 * the many quick answers do not all print as one flat block.
 *
 * @example
 * ```ts
 * answerLevel(300); // ≈ 0.72
 * answerLevel(1100); // ≈ 0.39
 * ```
 */
export function answerLevel(ms: number): number {
	const share = (Math.log(SLOWEST_MS) - Math.log(Math.max(1, ms))) / (Math.log(SLOWEST_MS) - Math.log(FASTEST_MS));
	return Math.min(1, Math.max(FLOOR, FLOOR + (1 - FLOOR) * share));
}

/**
 * Each slot's height and whether it was slow, from the checks themselves when the backend sent them, else from its stored height (which is
 * linear up to 2 s: `(2000 − ms) / 2000`).
 *
 * @example
 * ```ts
 * const { levels, slow } = laneLevels(slots, slotChecks(slots, health.checks));
 * ```
 */
export function laneLevels(slots: ReadonlyArray<LaneSlot>, checks: ReadonlyArray<HealthCheck | null>): { levels: Array<LaneSlot>; slow: Array<boolean> } {
	const levels: Array<LaneSlot> = [];
	const slow: Array<boolean> = [];
	slots.forEach((slot, index) => {
		const ms = checks[index]?.latencyMs;
		if (slot === null || slot === 0) {
			levels.push(slot);
			slow.push(false);
		} else if (ms !== null && ms !== undefined) {
			levels.push(answerLevel(ms));
			slow.push(ms >= SLOW_MS);
		} else {
			levels.push(answerLevel(Math.max(0, 2000 * (1 - slot))));
			slow.push(slot < 1 - SLOW_MS / 2000);
		}
	});
	return { levels, slow };
}

/** Eases a share of a step in and out, so the ribbon bends instead of breaking at each check. */
function bend(share: number): number {
	return (1 - Math.cos(Math.PI * share)) / 2;
}

/**
 * One frame of a source's health lane in ordered-dither ink: its last 24 checks as one ribbon, oldest on the left. The ribbon bends through
 * every check, standing taller the faster it answered; slow answers print amber; a missed check pulls it down to the bed, where a dry red
 * mark lies; checks that never happened leave only the dotted bed. Its surface moves a little, like water, and keeps a firm crest so the
 * line reads at a glance.
 *
 * Why one ribbon and not 24 bars: the lane is drawn at the dither's own grain (2 px), so it reads as dense and natural instead of a few
 * blocks, and a change from one check to the next shows as a slope.
 * How: each cell gets an ink strength and the fixed Bayer matrix decides whether it takes it, so the shimmer moves while the pattern stands still.
 *
 * @example
 * ```ts
 * paintHealthLane(image, { levels, slow, ink, slowInk, fail, paper, resting: false, checking: false, focus: null, time: 0 });
 * ```
 */
export function paintHealthLane(image: ImageData, frame: HealthLaneFrame): void {
	const { levels, slow, ink, slowInk, fail, paper, resting, checking, focus, time } = frame;
	const { width: cols, height: rows } = image;
	const count = levels.length;
	// The crest never touches the top row: the live dot needs room.
	const top = rows - 2;
	const pulse = 0.5 + 0.5 * Math.sin(time * 5.5);
	const at = (index: number): LaneSlot => levels[Math.min(count - 1, Math.max(0, index))] ?? null;
	const toneOf = (index: number): Rgb => (resting ? paper : slow[Math.min(count - 1, Math.max(0, index))] ? slowInk : ink);
	const centre = (index: number): number => ((index + 0.5) / count) * cols;
	const alpha = resting ? 150 : 255;
	const crests = new Array<number>(cols).fill(-1);
	const dryReach = Math.max(DRY_REACH, (count / cols) * DRY_MIN_COLUMN);

	image.data.fill(0);
	for (let x = 0; x < cols; x++) {
		// Where this column falls between two checks' middles.
		const place = ((x + 0.5) / cols) * count - 0.5;
		const left = Math.floor(place);
		const nearest = Math.min(count - 1, Math.max(0, Math.round(place)));
		const a = at(left);
		const b = at(left + 1);
		const known = at(nearest) !== null;
		const missed = known && at(nearest) === 0 && Math.abs(place - nearest) < dryReach;
		const weight = bend(Math.min(1, Math.max(0, place - left)));
		const height = known ? (a ?? 0) * (1 - weight) + (b ?? 0) * weight : 0;
		// The ink of the check that holds this part of the slope up.
		const owner = weight < 0.5 ? (a ? left : left + 1) : b ? left + 1 : left;
		const tone = toneOf(owner);
		// A low swell travels along the surface, like water; it stays out of the bed.
		const swell = height > 0.08 ? 0.6 * Math.sin(x * 0.38 - time * 1.7) * (0.55 + 0.45 * Math.sin(x * 0.09 + time * 0.55)) : 0;
		const crest = height > 0 ? Math.max(0, Math.min(top, Math.round(height * top + swell))) : -1;
		crests[x] = crest;

		for (let y = 0; y < rows; y++) {
			const threshold = ditherAt(x, y);
			const fromFoot = rows - 1 - y;

			if (missed && fromFoot < DRY) {
				// Every other cell of the foot: a short dotted dash where the ribbon should stand.
				if ((x + fromFoot) % 2 === 0) putCell(image, x, y, resting ? paper : fail, resting ? 150 : 240);
				continue;
			}
			if (crest >= 0 && fromFoot === crest) {
				putCell(image, x, y, tone, alpha);
				continue;
			}
			if (crest > 0 && fromFoot < crest) {
				// Under the crest the ink thins towards the bed, and a slow shimmer moves through it.
				const depth = fromFoot / crest;
				const strength = 0.06 + 0.5 * depth ** 1.4 + 0.06 * Math.sin(x * 0.45 - time * 1.3 + fromFoot * 0.7);
				if (threshold < strength * (resting ? 0.7 : 1)) {
					putCell(image, x, y, tone, alpha);
					continue;
				}
			}
			if (fromFoot === 0 && threshold < GROOVE) putCell(image, x, y, paper, 90);
		}
	}

	// The newest check that ran wears a dot; while a check is out it breathes.
	let newest = count - 1;
	while (newest >= 0 && at(newest) === null) newest--;
	const dots: Array<{ index: number; big: boolean }> = [];
	if (newest >= 0 && !resting) dots.push({ index: newest, big: checking });
	if (focus !== null && focus !== newest && at(focus) !== null) dots.push({ index: focus, big: false });
	else if (focus !== null && focus === newest) dots[0] = { index: focus, big: true };
	for (const { index, big } of dots) {
		const x = Math.min(cols - 1, Math.max(0, Math.round(centre(index) - 0.5)));
		const level = at(index);
		const tone = level === 0 ? fail : toneOf(index);
		const crest = level === 0 ? 0 : Math.max(0, crests[x] ?? 0);
		const y = rows - 1 - crest;
		const reach = big ? (checking ? 1 + Math.round(pulse) : 1) : 1;
		for (let dx = -reach; dx <= reach; dx++) {
			for (let dy = -reach; dy <= reach; dy++) {
				const ring = Math.abs(dx) === reach || Math.abs(dy) === reach;
				const corner = Math.abs(dx) === reach && Math.abs(dy) === reach;
				if (corner && reach > 0) continue;
				const cx = x + dx;
				const cy = y + dy;
				if (cx < 0 || cx >= cols || cy < 0 || cy >= rows) continue;
				putCell(image, cx, cy, tone, ring && big && checking ? Math.round(120 + 135 * pulse) : 255);
			}
		}
	}
}

/**
 * The lane's slots from a `sources_health` row: its heights, newest last, with the part never checked set to `null`.
 *
 * Trap: the backend pads a short history with zeros, and a zero is also a missed check, so only the number of stored checks can tell them
 * apart. `checkCount` will not do: it counts only the newest 24, the ones the figures come from.
 *
 * @example
 * ```ts
 * laneSlotsOf({ history: [0, 0, 0.8, 0.9], checks: [a, b] }); // [null × 94, 0.8, 0.9]
 * ```
 */
export function laneSlotsOf(health: Pick<SourceHealthSnapshot, "history" | "checks" | "checkCount"> | undefined): Array<LaneSlot> {
	const heights = (health?.history ?? []).slice(-LANE_SLOTS);
	const real = Math.min(heights.length, health?.checks?.length ?? health?.checkCount ?? heights.length);
	const known = heights.slice(heights.length - real).map((height) => Math.min(1, Math.max(0, height)));
	return [...Array<LaneSlot>(LANE_SLOTS - known.length).fill(null), ...known];
}

/** The stored check behind each slot, lined up from the newest end; `null` before the first and where the backend sent none. */
export function slotChecks(slots: ReadonlyArray<number | null>, checks: ReadonlyArray<HealthCheck> | undefined): Array<HealthCheck | null> {
	const list = checks ?? [];
	return slots.map((slot, index) => (slot === null ? null : (list[list.length - (slots.length - index)] ?? null)));
}
