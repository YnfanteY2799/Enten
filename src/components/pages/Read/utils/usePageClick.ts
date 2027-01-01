import { useEffect, useEffectEvent, type RefObject } from "react";
import { isControl } from "./view.ts";

/**
 * A click on the page itself, and not on a button or a link in it. It is a short way for the mouse only.
 *
 * Trap: the page is no control, so nobody without a mouse finds this. What it does needs a button and a key as well: see `BarsButton`.
 *
 * @example
 * ```ts
 * usePageClick(scroller, onMiddle);
 * ```
 */
export default function usePageClick(page: RefObject<HTMLElement | null>, onClick: (event: MouseEvent) => void): void {
	// Memoized Functions
	const onPage = useEffectEvent((event: MouseEvent): void => {
		if (event.target && !isControl(event.target)) onClick(event);
	});

	// Effects
	useEffect(() => {
		const element = page.current;
		element?.addEventListener("click", onPage);
		return (): void => element?.removeEventListener("click", onPage);
	}, [page]);
}
