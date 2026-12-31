import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";

/** The bars go this long after the pointer stopped. */
const REST_MS = 2000;
/** After they were put away by hand, the hand still moves a little. */
const QUIET_MS = 600;

type Bars = {
	shown: boolean;
	wake: () => void;
	/** The click in the middle. */
	toggle: () => void;
	onPointerMove: (event: PointerEvent<HTMLElement>) => void;
};

/**
 * When the bars of the reader are there: they come with the mouse, a click in the middle and any focus, and go by themselves. They stay while the
 * pointer or the focus is on them, or a panel is open.
 *
 * @example
 * ```tsx
 * const bars = useBars(root);
 * <div ref={root} onPointerMove={bars.onPointerMove} onFocus={bars.wake} />
 * ```
 */
export default function useBars(root: RefObject<HTMLElement | null>): Bars {
	// Refs
	const rest = useRef<number | null>(null);
	const quietUntil = useRef<number>(0);

	// State
	const [shown, setShown] = useState<boolean>(true);

	// Memoized Functions
	const wake = useCallback((): void => {
		function onRest(): void {
			const busy = root.current?.querySelector("[data-watch-panel], [data-read-bars] :hover, [data-read-bars] :focus-visible");
			if (busy) rest.current = window.setTimeout(onRest, REST_MS);
			else setShown(false);
		}
		setShown(true);
		if (rest.current !== null) window.clearTimeout(rest.current);
		rest.current = window.setTimeout(onRest, REST_MS);
	}, [root]);

	// Effects
	useEffect(() => {
		wake();
		return (): void => {
			if (rest.current !== null) window.clearTimeout(rest.current);
		};
	}, [wake]);

	return {
		shown,
		wake,
		toggle: () => {
			if (!shown) {
				wake();
				return;
			}
			quietUntil.current = performance.now() + QUIET_MS;
			setShown(false);
		},
		onPointerMove: ({ pointerType, movementX, movementY }) => {
			if (pointerType === "touch" || Math.abs(movementX) + Math.abs(movementY) < 2 || performance.now() < quietUntil.current) return;
			wake();
		},
	};
}
