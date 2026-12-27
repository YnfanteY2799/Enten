import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * Whether the page is scrolled past an element: what is sticky under it is at the top of the window then.
 *
 * Trap: measured against `#enten-main`, which is what scrolls. Against the window, an element that is still further down counts as gone too.
 *
 * @example
 * ```tsx
 * const { ref, stuck } = useStuck();
 * <div ref={ref} /><div className="sticky top-0" data-stuck={stuck} />
 * ```
 */
export default function useStuck(): { ref: RefObject<HTMLDivElement | null>; stuck: boolean } {
	// Refs
	const ref = useRef<HTMLDivElement>(null);

	// State
	const [stuck, setStuck] = useState<boolean>(false);

	// Effects
	useEffect(() => {
		const mark = ref.current;
		if (!mark) return undefined;
		const observer = new IntersectionObserver(([entry]) => setStuck(entry !== undefined && !entry.isIntersecting), {
			root: document.getElementById("enten-main"),
			rootMargin: "0px 0px 100000px 0px",
		});
		observer.observe(mark);
		return (): void => observer.disconnect();
	}, []);

	return { ref, stuck };
}
