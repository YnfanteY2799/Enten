import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The hero's landmarks for the dithered sky, in CSS pixels from the card's top left corner. */
export type SkyStage = {
	width: number;
	height: number;
	/** Where the text column ends. The print is quiet before it. */
	quietTo: number;
	/** Where the chart card starts. The open pond between the two is where the sun stands. */
	gapTo: number;
	/** The water's surface. */
	horizon: number;
	/** One dither cell: a whole number of screen pixels, or the cells come out uneven on a scaled display. */
	cell: number;
};

const CELL = 3;

/** How much of the card is water: a share of its height, within these bounds. */
const WATER = { share: 0.3, min: 64, max: 170 } as const;

function sameStage(a: SkyStage | null, b: SkyStage): boolean {
	return a !== null && (Object.keys(b) as Array<keyof SkyStage>).every((key) => a[key] === b[key]);
}

/**
 * Measures the Search hero for its sky: the card, the text column (`anchorRef` sits in it) and the chart card (`[data-sky-aside]`).
 *
 * Why one read for all three: they move together when the hero folds after a search, and the sun must not drift off the gap mid-fold.
 * Trap: the page zooms in when it opens and no observer fires when a transform ends, so sizes come from layout and the zoom is divided out.
 *
 * @example
 * ```ts
 * const { anchorRef, stage } = useSkyStage();
 * ```
 */
export default function useSkyStage(): { anchorRef: RefObject<HTMLDivElement | null>; stage: SkyStage | null } {
	// Refs
	const anchorRef = useRef<HTMLDivElement>(null);

	// State
	const [stage, setStage] = useState<SkyStage | null>(null);

	// Effects
	useLayoutEffect(() => {
		const anchor = anchorRef.current;
		const card = anchor?.closest("section");
		if (!anchor || !card) return;
		const measure = (): void => {
			const box = card.getBoundingClientRect();
			const zoom = box.width / card.offsetWidth || 1;
			const aside = card.querySelector<HTMLElement>("[data-sky-aside]");
			const width = card.offsetWidth;
			const height = card.offsetHeight;
			const dpr = window.devicePixelRatio || 1;
			const next: SkyStage = {
				width,
				height,
				quietTo: Math.round((anchor.getBoundingClientRect().right - box.left) / zoom),
				gapTo: aside ? Math.round((aside.getBoundingClientRect().left - box.left) / zoom) : width,
				horizon: Math.round(height - Math.min(WATER.max, Math.max(WATER.min, height * WATER.share))),
				cell: Math.max(1, Math.round(CELL * dpr)) / dpr,
			};
			setStage((prev) => (sameStage(prev, next) ? prev : next));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(card);
		observer.observe(anchor);
		const aside = card.querySelector("[data-sky-aside]");
		if (aside) observer.observe(aside);
		return (): void => observer.disconnect();
	}, []);

	return { anchorRef, stage };
}
