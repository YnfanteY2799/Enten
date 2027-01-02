/**
 * The beat of what moves by itself: 30 steps a second, whatever the screen.
 *
 * Why one beat for all of it: the browser puts the window together again for every frame in which something moved. The koi, the
 * picture of the sidebar, the drift behind the page and the small things on the crest move 30 times a second or less. With each on
 * frames of its own, a screen of 120 Hz still draws most of its frames. On the same frames, it draws 30.
 * Trap: a loop that is handed to the browser (`animate` with `repeat: Infinity` on `transform` or `opacity`) is not on the beat. The
 * browser draws every frame for as long as such a loop runs, also while it holds still. Measured on Settings, at 120 Hz: 27 % of a
 * core with three small loops on the crest, 22.6 % with the same three moved on the beat, 22.4 % with them still.
 * Trap: only for what nobody touches. What follows the pointer or answers a press moves on every frame.
 * The pond (`asciiEnten`) takes this number as its `fps`: each of its frames reads four to five whole layers back from their
 * canvases, so at the rate of a fast screen it kept a processor core busy. It counts its steps the same way, so it is on the beat.
 */
export const CALM_STEPS = 30;

/**
 * The number of the step that this frame is in. Whatever asks within one frame gets the same answer, so moving when it changes
 * keeps everything on the same frames.
 *
 * @example
 * ```ts
 * const beat = calmBeat();
 * if (beat === seen) return;
 * seen = beat;
 * ```
 */
export function calmBeat(): number {
	return Math.floor((Number(document.timeline.currentTime) * CALM_STEPS) / 1000);
}
