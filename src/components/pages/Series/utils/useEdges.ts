import { useEffect, type RefObject } from "react";

/**
 * Says on the element itself (`data-more`) whether there is more above, below or both, for a list that scrolls without a scrollbar: its edge can
 * fade there. Written on the element and not kept as state, so scrolling draws nothing again.
 *
 * @example
 * ```tsx
 * useEdges(ref);
 * <div ref={ref} className="overflow-y-auto data-[more=below]:mask-[…]" />
 * ```
 */
export default function useEdges(ref: RefObject<HTMLElement | null>, on: boolean): void {
	useEffect(() => {
		const list = ref.current;
		if (!list || !on) return undefined;
		const look = (): void => {
			const above = list.scrollTop > 2;
			const below = list.scrollHeight - list.clientHeight - list.scrollTop > 2;
			list.dataset.more = above && below ? "both" : above ? "above" : below ? "below" : "none";
		};
		const sizes = new ResizeObserver(look);
		sizes.observe(list);
		for (const card of list.children) sizes.observe(card);
		list.addEventListener("scroll", look, { passive: true });
		look();
		return (): void => {
			sizes.disconnect();
			list.removeEventListener("scroll", look);
		};
	}, [ref, on]);
}
