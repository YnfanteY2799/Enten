import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** Dither cells across an element, and the size of one in CSS pixels. `cols` is 0 until the element has been measured. */
export type Cells = { cols: number; cell: number };

/**
 * How many dither cells fit across an element, kept up to date while it changes size.
 *
 * Why not just `size`: on a scaled display a cell has to be a whole number of screen pixels, or the cells come out uneven.
 * Trap: the width comes from the observer, not from `getBoundingClientRect`. The page zooms in when it opens, and only the observer ignores that.
 *
 * @example
 * ```ts
 * const { hostRef, cols, cell } = useCells(2);
 * ```
 */
export default function useCells(size: number): Cells & { hostRef: RefObject<HTMLDivElement | null> } {
	// Refs
	const hostRef = useRef<HTMLDivElement>(null);

	// State
	const [cells, setCells] = useState<Cells>({ cols: 0, cell: size });

	// Effects
	useLayoutEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		const observer = new ResizeObserver(([entry]) => {
			if (!entry) return;
			const dpr = window.devicePixelRatio || 1;
			const cell = Math.max(1, Math.round(size * dpr)) / dpr;
			const cols = Math.floor(entry.contentRect.width / cell);
			setCells((prev) => (prev.cols === cols && prev.cell === cell ? prev : { cols, cell }));
		});
		observer.observe(host);
		return (): void => observer.disconnect();
	}, [size]);

	return { ...cells, hostRef };
}
