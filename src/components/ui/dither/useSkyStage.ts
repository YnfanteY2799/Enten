import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/** The hero's landmarks for the dithered sky, in CSS pixels from the card's top left corner. */
export type SkyStage = {
	width: number;
	height: number;
	/** Where the text column ends. The print is quiet before it. */
	quietTo: number;
	/** Where something on the right starts (`[data-sky-aside]`), or the card's right edge. The open sky before it is where the sun stands. */
	gapTo: number;
	/** The water's surface: just over the filters (`[data-sky-water]`). */
	horizon: number;
	/** One dither cell: a whole number of screen pixels, or the cells come out uneven on a scaled display. */
	cell: number;
};

const CELL = 3;

/** How much of the card is water when there is no `[data-sky-water]`: a share of its height, within these bounds. */
const WATER = { share: 0.3, min: 64, max: 170 } as const;

/** The surface stands this far over the first row of filters, so the chips sit in the water and not on its edge. */
const SURFACE_OVER = 10;

function sameStage(a: SkyStage | null, b: SkyStage): boolean {
	return a !== null && (Object.keys(b) as Array<keyof SkyStage>).every((key) => a[key] === b[key]);
}

/**
 * Measures a pond hero (Search, Sources) for its sky: the card, the text column (`anchorRef` sits in it), anything on its right (`[data-sky-aside]`,
 * optional) and the filters (`[data-sky-water]`), whose top is the water's surface.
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
			const water = card.querySelector<HTMLElement>("[data-sky-water]");
			const width = card.offsetWidth;
			const height = card.offsetHeight;
			const dpr = window.devicePixelRatio || 1;
			const next: SkyStage = {
				width,
				height,
				quietTo: Math.round((anchor.getBoundingClientRect().right - box.left) / zoom),
				gapTo: aside ? Math.round((aside.getBoundingClientRect().left - box.left) / zoom) : width,
				horizon: water
					? Math.round((water.getBoundingClientRect().top - box.top) / zoom - SURFACE_OVER)
					: Math.round(height - Math.min(WATER.max, Math.max(WATER.min, height * WATER.share))),
				cell: Math.max(1, Math.round(CELL * dpr)) / dpr,
			};
			setStage((prev) => (sameStage(prev, next) ? prev : next));
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(card);
		observer.observe(anchor);
		for (const part of card.querySelectorAll("[data-sky-aside], [data-sky-water]")) observer.observe(part);
		return (): void => observer.disconnect();
	}, []);

	return { anchorRef, stage };
}
