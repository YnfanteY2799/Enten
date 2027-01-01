import { useCallback, useState, type RefCallback } from "react";

import type { Size } from "./spreads.ts";

/**
 * How large the room for the pages is, in points of the page. `room` goes on its element, which may come later than what asks.
 *
 * Why not `useMeasure`: that one gives what is seen, and while the page comes in it is drawn a little smaller.
 *
 * @example
 * ```ts
 * const { stage, room } = useStage();
 * ```
 */
export default function useStage(): { stage: Size; room: RefCallback<HTMLElement> } {
	// State
	const [stage, setStage] = useState<Size>({ width: 0, height: 0 });

	// Memoized Functions
	const room = useCallback((element: HTMLElement | null) => {
		if (!element) return;
		const measure = (): void =>
			setStage((prev) => {
				const next = { width: element.clientWidth, height: element.clientHeight };
				return prev.width === next.width && prev.height === next.height ? prev : next;
			});
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return (): void => observer.disconnect();
	}, []);

	return { stage, room };
}
