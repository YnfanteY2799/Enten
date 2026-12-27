import { ditherAt, putCell, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";

type TideFrame = {
	/** Seconds, for the swell. */
	time: number;
	/** How high the water stands in each part, in cells over the foot. */
	levels: ReadonlyArray<number>;
	/** The columns where the first part starts and the last one ends. */
	left: number;
	right: number;
	/** How high it stands left of the first part, where it meets the pond. */
	shore: number;
	/** The cells at the foot where the words stand. The ink is thin there. */
	foot: number;
	/** The part that is lit, and how far it is, 0 to 1. */
	lit: ReadonlyArray<number>;
	ink: Rgb;
	foam: Rgb;
};

/** The share of a part, on each side, over which the water climbs to its neighbour. */
const SLOPE = 0.3;

/** The height at a column: flat in the middle of a part, a slope between two. */
function levelAt(x: number, { levels, left, right, shore }: TideFrame): number {
	const wide = (right - left) / levels.length;
	const place = (x - left) / wide;
	const index = Math.floor(place);
	const here = index < 0 ? shore : (levels[index] ?? levels[levels.length - 1] ?? 0);
	const inside = place - index;
	// Left of the first part the water comes up from the pond over a whole part.
	if (index < 0) return shore + ((levels[0] ?? 0) - shore) * 0.5 * smoothstep(-0.7, 0, place);
	if (inside < SLOPE) {
		const before = index === 0 ? shore : (levels[index - 1] ?? here);
		return before + (here - before) * (0.5 + 0.5 * smoothstep(0, SLOPE, inside));
	}
	if (inside > 1 - SLOPE && index < levels.length - 1) {
		const after = levels[index + 1] ?? here;
		return here + (after - here) * 0.5 * smoothstep(1 - SLOPE, 1, inside);
	}
	return here;
}

function swell(x: number, time: number): number {
	return Math.sin(x * 0.075 + time * 0.9) * 0.9 + Math.sin(x * 0.16 - time * 0.62) * 0.55;
}

/**
 * Paints where the series stand as one water in ordered dither: higher where there are more. A line of foam on top, dense ink under it that thins out
 * towards the words at the foot.
 *
 * Returns the row of the surface at the middle of each part, for what floats there.
 *
 * @example
 * ```ts
 * const rows = paintStandTide(image, { time, levels: [12, 30, 6], left: 20, right: 180, shore: 8, foot: 18, lit: [0, 1, 0], ink, foam });
 * ```
 */
export function paintStandTide(image: ImageData, frame: TideFrame): Array<number> {
	const { width: cols, height: rows } = image;
	const { time, levels, left, right, foot, lit, ink, foam } = frame;
	const wide = (right - left) / levels.length;
	const floor = rows - foot;
	image.data.fill(0);

	for (let x = 0; x < cols; x++) {
		// It fades in from the left, so there is no edge where the canvas begins.
		const near = smoothstep(0, Math.max(1, left * 0.9), x);
		const light = lit[Math.floor((x - left) / wide)] ?? 0;
		const top = floor - levelAt(x, frame) + swell(x, time);
		for (let y = Math.max(0, Math.floor(top)); y < rows; y++) {
			const depth = y - top;
			if (depth < 1.1) {
				if (near > ditherAt(x, y)) putCell(image, x, y, foam, 150 + 90 * light);
				continue;
			}
			// Dense under the surface, thin at the foot. Two slow bands run through it, so it reads as water.
			const deep = y < floor ? 0.78 - 0.34 * (depth / Math.max(1, floor - top)) : 0.4 - 0.3 * smoothstep(0, foot * 0.6, y - floor);
			const band = 0.1 * Math.sin(y * 0.5 + x * 0.05 + time * 0.7) + 0.06 * Math.sin(y * 0.23 - x * 0.09 - time * 0.4);
			const strength = (deep + band + light * (y < floor ? 0.3 : 0.12)) * near;
			if (strength > ditherAt(x, y)) putCell(image, x, y, ink, y < floor ? 215 : 120);
		}
	}
	return levels.map((level, index) => floor - level + swell(left + wide * (index + 0.5), time));
}
