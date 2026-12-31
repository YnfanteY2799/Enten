import { useLayoutEffect, useState, type RefObject } from "react";

import type { Size } from "./spreads.ts";

/**
 * How large the room for the pages is, in points of the page.
 *
 * Why not `useMeasure`: that one gives what is seen, and while the page comes in it is drawn a little smaller.
 *
 * @example
 * ```ts
 * const stage = useStage(ref);
 * ```
 */
export default function useStage(ref: RefObject<HTMLElement | null>): Size {
	// State
	const [size, setSize] = useState<Size>({ width: 0, height: 0 });

	// Effects
	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;
		const measure = (): void =>
			setSize((prev) => {
				const next = { width: element.clientWidth, height: element.clientHeight };
				return prev.width === next.width && prev.height === next.height ? prev : next;
			});
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return (): void => observer.disconnect();
	}, [ref]);

	return size;
}
