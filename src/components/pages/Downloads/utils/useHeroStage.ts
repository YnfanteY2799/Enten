import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The hero's landmarks, in CSS pixels from the card's top left corner. */
export type HeroStage = {
	width: number;
	height: number;
	/** The plot's sides: a minute ago, and now. */
	left: number;
	right: number;
	/** The top of the speed scale, and 0 MB/s. */
	top: number;
	zero: number;
	/** Where the water turns solid: the plot's lower edge. */
	deep: number;
	/** One dither cell. A whole number of screen pixels, or the cells come out uneven on a scaled display. */
	cell: number;
};

const CELL = 3;
/** Air over the scale's top, for the spray. */
const HEADROOM = 26;
/** Living water under zero: the koi's half of the picture. */
const BED = 92;

/** The dither column where the numbers start, so the print can go quiet behind them. Past the canvas when they stand under the plot. */
export function quietColumn({ right, width, cell }: HeroStage): number {
	return right < width * 0.9 ? Math.round(right / cell) : Math.ceil(width / cell) * 2;
}

function sameStage(a: HeroStage | null, b: HeroStage): boolean {
	return a !== null && (Object.keys(b) as Array<keyof HeroStage>).every((key) => a[key] === b[key]);
}

/**
 * Measures the card and the plot inside it together, so sky, river, koi and labels agree on where the waterline is.
 *
 * Why both in one read: two observers fire at different moments, and a scroll in between would pull the chart off its labels.
 * Trap: the first read happens while `PageTransition` still zooms the page in, and no observer fires when a transform ends. So the zoom is divided out.
 *
 * @example
 * ```ts
 * const { cardRef, plotRef, stage } = useHeroStage();
 * ```
 */
export default function useHeroStage(): { cardRef: RefObject<HTMLDivElement | null>; plotRef: RefObject<HTMLDivElement | null>; stage: HeroStage | null } {
	// Refs
	const cardRef = useRef<HTMLDivElement>(null);
	const plotRef = useRef<HTMLDivElement>(null);

	// State
	const [stage, setStage] = useState<HeroStage | null>(null);

	// Effects
	useLayoutEffect(() => {
		const card = cardRef.current;
		const plot = plotRef.current;
		if (!card || !plot) return;
		const measure = (): void => {
			const outer = card.getBoundingClientRect();
			const inner = plot.getBoundingClientRect();
			const dpr = window.devicePixelRatio || 1;
			// How much a transform shrinks the card right now. The computed width never includes one.
			const zoom = outer.width / Number.parseFloat(getComputedStyle(card).width) || 1;
			const top = (inner.top - outer.top) / zoom;
			const bottom = (inner.bottom - outer.top) / zoom;
			const next: HeroStage = {
				width: outer.width / zoom,
				height: outer.height / zoom,
				left: (inner.left - outer.left) / zoom,
				right: (inner.right - outer.left) / zoom,
				top: Math.round(top + HEADROOM),
				zero: Math.round(bottom - BED),
				deep: Math.round(bottom),
				cell: Math.max(1, Math.round(CELL * dpr)) / dpr,
			};
			setStage((prev) => (sameStage(prev, next) ? prev : next));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(card);
		observer.observe(plot);
		return (): void => observer.disconnect();
	}, []);

	return { cardRef, plotRef, stage };
}
