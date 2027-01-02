/**
 * The slow drift behind every page: how often it moves, and where a path is at a given second.
 *
 * Why its own clock and not `animate` with keyframes: the browser runs such a loop by itself, and for as long as one runs it puts the
 * whole window together again on every frame of the screen, also while nothing moves. Measured on Settings: 35 % of a core with three
 * clouds looping, 19 % with the same clouds moved ten times a second by this clock, 16 % with the clouds still.
 */

/**
 * The drift moves on one of this many steps of the calm beat (`calmBeat.ts`): ten positions a second. A cloud moves four pixels a
 * second at most and is blurred, and the grain changes its opacity by 0.05 in four seconds, so a step cannot be seen.
 * Trap: only for what moves less than a pixel, or changes less than can be seen, from one step to the next. Anything faster would
 * stutter.
 */
export const DRIFT_EVERY = 3;

/**
 * Where a looping path of keyframes is after `seconds`, as `animate` with `repeat: Infinity` has it: the points are spread evenly
 * over `duration`, with `ease` between each two.
 */
export function alongPath(path: ReadonlyArray<number>, duration: number, seconds: number, ease: (progress: number) => number = (progress) => progress): number {
	const spans = path.length - 1;
	const progress = ((seconds % duration) / duration) * spans;
	const span = Math.min(spans - 1, Math.floor(progress));
	const from = path[span] ?? 0;
	return from + ((path[span + 1] ?? from) - from) * ease(progress - span);
}
