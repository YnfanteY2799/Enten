import { useRef, type WheelEvent } from "react";

/** One notch of a wheel. A touchpad sends many small ones. */
const NOTCH = 120;
/** Turned again sooner than this, it is still the same turn. */
const SAME_TURN_MS = 400;

/**
 * The mouse wheel over the video: up is louder. `turn` hears of every notch, and whether the wheel was still turning.
 *
 * @example
 * ```tsx
 * <div onWheel={useWheel((up, turning) => louder(up ? 5 : -5, turning))} />
 * ```
 */
export default function useWheel(turn: (up: boolean, turning: boolean) => void): (event: WheelEvent) => void {
	// Refs
	const turned = useRef<{ sum: number; at: number }>({ sum: 0, at: 0 });

	return ({ nativeEvent, ctrlKey, target, timeStamp }) => {
		// `deltaY` depends on how many lines Windows scrolls for a notch. This does not, and it counts up as more.
		const by = "wheelDeltaY" in nativeEvent ? Number(nativeEvent.wheelDeltaY) : -nativeEvent.deltaY;
		// With Ctrl it makes the page larger, and a panel scrolls.
		if (ctrlKey || by === 0 || (target instanceof Element && target.closest("[data-watch-panel]"))) return;
		const last = turned.current;
		const turning = timeStamp - last.at < SAME_TURN_MS;
		const goesOn = turning && Math.sign(last.sum) === Math.sign(by);
		const sum = (goesOn ? last.sum : 0) + by;
		const notches = Math.trunc(sum / NOTCH);
		turned.current = { sum: sum - notches * NOTCH, at: timeStamp };
		for (let one = 0; one < Math.abs(notches); one++) turn(sum > 0, turning || one > 0);
	};
}
