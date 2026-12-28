import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { animate, useReducedMotion } from "motion/react";
import { useEffect, type RefObject } from "react";

type Place = { x: number; y: number };

/** Where a card is drawn now, also half way through a move. */
function shift(element: HTMLElement): Place {
	const { transform } = getComputedStyle(element);
	if (transform === "none") return { x: 0, y: 0 };
	const { m41, m42 } = new DOMMatrixReadOnly(transform);
	return { x: m41, y: m42 };
}

/**
 * Cards glide to their new places when their grid gets another number of columns: the side column folds, or the window changes size.
 *
 * Why not `layout`: it measures when React draws, and here only the width changes.
 *
 * @example
 * ```tsx
 * useFlow(listRef);
 * <ul ref={listRef} className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]">…</ul>
 * ```
 */
export default function useFlow(ref: RefObject<HTMLElement | null>): void {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Effects
	useEffect(() => {
		const grid = ref.current;
		if (!grid || reduce) return undefined;
		let columns = 0;
		let places = new Map<Element, Place>();
		const observer = new ResizeObserver(() => {
			const now = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
			const cards = [...grid.children].filter((card): card is HTMLElement => card instanceof HTMLElement);
			const next = new Map(cards.map((card) => [card as Element, { x: card.offsetLeft, y: card.offsetTop }]));
			if (columns !== 0 && now !== columns)
				for (const card of cards) {
					const from = places.get(card);
					const to = next.get(card);
					if (!from || !to || (from.x === to.x && from.y === to.y)) continue;
					const { x, y } = shift(card);
					animate(card, { x: [from.x - to.x + x, 0], y: [from.y - to.y + y, 0] }, { duration: 0.46, ease: MOTION_EASE_SMOOTH });
				}
			columns = now;
			places = next;
		});
		observer.observe(grid);
		return (): void => observer.disconnect();
	}, [ref, reduce]);
}
