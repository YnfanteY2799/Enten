import { animate, useInView, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { useEffect, type RefObject } from "react";

type Loop = { part: string; frames: Array<string>; opacity?: Array<number>; times?: Array<number>; seconds: number; back?: boolean };

/** What moves in the water, by `data-water`. Whole transforms and opacity: the page does not have to draw a frame of it. */
const LOOPS: ReadonlyArray<Loop> = [
	{ part: "sea", frames: ["translateY(-3px)", "translateY(4px)"], seconds: 5.2, back: true },
	{ part: "sway", frames: ["translateX(-1.6%) skewX(-1.2deg)", "translateX(1.6%) skewX(1.2deg)"], seconds: 4.4, back: true },
	{ part: "rays", frames: ["translateX(-24px)", "translateX(24px)"], seconds: 7, back: true },
	{ part: "edge", frames: ["translateX(0px)", "translateX(60px)"], seconds: 2.6 },
	{ part: "far", frames: ["translateX(60px)", "translateX(0px)"], seconds: 4.3 },
	{
		part: "bubble",
		frames: [
			"translate(0px, 0px)",
			"translate(2px, -8px)",
			"translate(5px, -26px)",
			"translate(-3px, -58px)",
			"translate(2px, -78px)",
			"translate(2px, -78px)",
		],
		opacity: [0, 0.9, 0.9, 0.8, 0, 0],
		times: [0, 0.08, 0.34, 0.6, 0.72, 1],
		seconds: 5.7,
	},
];
/** Faster while it is pointed at. */
const STIRRED = 2.6;

/**
 * Keeps the water of a card moving while it can be seen (D-80). Still under reduced motion.
 *
 * @example
 * ```tsx
 * const ref = useRef<HTMLSpanElement>(null);
 * useWater(ref, item.seriesId);
 * <span ref={ref}><span data-water="sea" /></span>
 * ```
 */
export default function useWater(ref: RefObject<HTMLElement | null>, seed: number): void {
	// Hooks
	const seen = useInView(ref);
	const reduce = Boolean(useReducedMotion());

	// Effects
	useEffect(() => {
		const host = ref.current;
		if (!host || !seen || reduce) return undefined;
		const runs: Array<AnimationPlaybackControls> = [];
		for (const { part, frames, opacity, times, seconds, back } of LOOPS) {
			for (const [index, piece] of host.querySelectorAll(`[data-water="${part}"]`).entries()) {
				// No two cards, and no two bubbles, move together.
				const delay = -(((seed * 1.37 + index * 1.9) % 1) * seconds + index * 1.3);
				runs.push(
					animate(
						piece,
						{ transform: frames, ...(opacity && { opacity }) },
						{ duration: seconds, delay, times, ease: back ? "easeInOut" : "linear", repeat: Number.POSITIVE_INFINITY, repeatType: back ? "mirror" : "loop" },
					),
				);
			}
		}
		const card = host.closest("a, button");
		const stir = (): void => {
			for (const run of runs) run.speed = STIRRED;
		};
		const calm = (): void => {
			for (const run of runs) run.speed = 1;
		};
		card?.addEventListener("pointerenter", stir);
		card?.addEventListener("pointerleave", calm);
		return (): void => {
			card?.removeEventListener("pointerenter", stir);
			card?.removeEventListener("pointerleave", calm);
			for (const run of runs) run.stop();
		};
	}, [ref, seen, reduce, seed]);
}
