import { range, toPath, type Point } from "./geometry.ts";
import { createRandom } from "./noise.ts";
import type { SwordSpec } from "./blade-shape.ts";

/**
 * How a sword breaks: jagged cuts across the blade split it into pieces (the hilt with the lower blade, then the
 * shards toward the tip). Each piece is a clip polygon in the sword's local frame (tsuba at 0, tip along +x) and the
 * point it spins about when it flies off.
 */

export type ShardArt = {
	/** Clip polygon in the sword's local frame. */
	clip: string;
	/** Middle of the piece's blade, in the local frame (its spin pivot). */
	center: Point;
};

/** How far the clips reach past the sword on every side (they only need to cover it). */
const REACH = { across: 420, back: 260, forward: 160 } as const;

/** A jagged line across the blade at `x`: a few sharp zig-zags, tilted a little, so the break looks snapped, not sliced. */
function createCut(x: number, width: number, random: () => number): Array<Point> {
	const tilt = (random() - 0.5) * 0.5;
	const teeth = range(-1, 1, 6).map((u, i): Point => {
		const y = u * width * 0.75;
		const zig = (i % 2 === 0 ? -1 : 1) * width * (0.12 + 0.12 * random());
		return [x + tilt * y + zig, y];
	});
	return [[x + tilt * -REACH.across, -REACH.across], ...teeth, [x + tilt * REACH.across, REACH.across]];
}

/** Pieces between consecutive cuts (`cuts` are local x positions along the blade, increasing). */
export function createShards(spec: SwordSpec, cuts: ReadonlyArray<number>, tipX: number): Array<ShardArt> {
	const random = createRandom(spec.seed + 90);
	const lines = cuts.map((x) => createCut(x, spec.width, random));
	const start: Array<Point> = [
		[-spec.hilt - REACH.back, -REACH.across],
		[-spec.hilt - REACH.back, REACH.across],
	];
	const end: Array<Point> = [
		[tipX + REACH.forward, -REACH.across],
		[tipX + REACH.forward, REACH.across],
	];
	const bounds = [start, ...lines, end];
	const edges = [-spec.hilt * 0.55, ...cuts, tipX];

	return bounds.slice(0, -1).map((back, index) => {
		const front = bounds[index + 1] ?? end;
		const from = edges[index] ?? 0;
		const to = edges[index + 1] ?? tipX;
		const middle = (from + to) / 2;
		return { clip: toPath([...front, ...[...back].reverse()]), center: [middle, -spec.sori * (Math.max(0, middle) / spec.length) ** 2] };
	});
}
