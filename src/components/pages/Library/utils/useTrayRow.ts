import { useEffect, useLayoutEffect, type RefObject } from "react";

/** Puts every tray after the row its card is in, by `order`. */
function placeTrays(list: HTMLElement): void {
	const lines = [...list.children].filter((line) => line instanceof HTMLElement);
	const trays = new Set(lines.filter((line) => line.matches("[data-stack-tray]")));
	if (trays.size === 0) {
		for (const line of lines) line.style.order = "";
		return;
	}
	const gap = Number.parseFloat(getComputedStyle(list).columnGap) || 0;
	let row = 0;
	let used = 0;
	for (const line of lines) {
		if (trays.has(line)) {
			line.style.order = String(row * 2 + 1);
			continue;
		}
		// One that is on its way out has no place.
		const { position, width } = getComputedStyle(line);
		if (position === "absolute") continue;
		// Not its box in the window: it may still be growing.
		const wide = Number.parseFloat(width) || 0;
		if (used > 0 && used + gap + wide > list.clientWidth + 0.5) {
			row += 1;
			used = 0;
		}
		used += (used > 0 ? gap : 0) + wide;
		line.style.order = String(row * 2);
	}
}

/**
 * Keeps the row of an opened card whole on a shelf that wraps, as *Spine* does: its tray goes under the row, as `grid-flow-row-dense` does it
 * for the others.
 *
 * Why by hand: CSS cannot say "after this row" for things that wrap.
 *
 * @example
 * ```ts
 * useTrayRow(ref, look === "spine");
 * ```
 */
export default function useTrayRow(ref: RefObject<HTMLElement | null>, on: boolean): void {
	// Effects
	// After every drawing: cards come and go, and so does a tray.
	useLayoutEffect(() => {
		if (!on) return;
		for (const list of ref.current?.querySelectorAll<HTMLElement>("[data-flow-grid]") ?? []) placeTrays(list);
	});

	useEffect(() => {
		const host = ref.current;
		if (!on || !host) return;
		const watch = new ResizeObserver(() => {
			for (const list of host.querySelectorAll<HTMLElement>("[data-flow-grid]")) placeTrays(list);
		});
		watch.observe(host);
		return (): void => {
			watch.disconnect();
			// The same cards are drawn in another style now.
			for (const line of host.querySelectorAll<HTMLElement>("[data-flow-grid] > li")) line.style.order = "";
		};
	}, [ref, on]);
}
