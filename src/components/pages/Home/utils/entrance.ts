import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { stagger, type Variants } from "motion/react";

import type { HomeCard, HomeEntrance, HomeLayout } from "@/api/Home/index.ts";

/*
 * How a section's items come in, one after another, inside `Entrance`. Movement and opacity only (D-54); under reduced motion only the opacity
 * is left.
 */

/** `step` is only ever a layout's own: a short *rise* for lines of text, or a list seems to shake. */
export type EntranceKind = HomeEntrance | "step";

/** What the builder offers after *Auto*, in its order. */
export const ENTRANCES: ReadonlyArray<HomeEntrance> = ["rise", "drop", "slide", "ripple", "deal", "turn", "fade", "none"];

const shown = (duration: number): Variants[string] => ({ opacity: 1, x: 0, y: 0, rotate: 0, rotateY: 0, transition: { duration, ease: MOTION_EASE_OUT } });

const RISE: Variants = { hidden: { opacity: 0, y: 22 }, shown: shown(0.5) };
const STILL: Variants = { hidden: { opacity: 1 }, shown: { opacity: 1 } };

/**
 * What one item does.
 *
 * Trap: *slide* and *deal* come from the left, never the right. That makes a carousel wider while it is measured, and leaves an arrow on a row with
 * nothing more to show.
 */
export const ITEM: Record<EntranceKind, Variants> = {
	rise: RISE,
	ripple: RISE,
	step: { hidden: { opacity: 0, y: 10 }, shown: shown(0.36) },
	drop: { hidden: { opacity: 0, y: -30 }, shown: shown(0.55) },
	slide: { hidden: { opacity: 0, x: -32 }, shown: shown(0.5) },
	deal: { hidden: { opacity: 0, x: -46, y: -34, rotate: -9 }, shown: shown(0.5) },
	turn: { hidden: { opacity: 0, rotateY: -78, originX: 0, transformPerspective: 900 }, shown: shown(0.7) },
	fade: { hidden: { opacity: 0 }, shown: shown(0.6) },
	none: STILL,
};

const IN_ORDER: Variants = { hidden: {}, shown: { transition: { delayChildren: stagger(0.045, { startDelay: 0.04 }) } } };
const OUTWARD: Variants = { hidden: {}, shown: { transition: { delayChildren: stagger(0.075, { startDelay: 0.04, from: "center" }) } } };

/** The section itself only sets the pace. Twelve items, the most there are, take about half a second to start. */
export function paceOf(kind: EntranceKind): Variants {
	return kind === "ripple" ? OUTWARD : IN_ORDER;
}

/** The one a layout has when none is picked: the way it is read. */
export function ownEntrance(layout: HomeLayout, card: HomeCard): EntranceKind {
	switch (layout) {
		case "list":
		case "compact":
		case "timeline":
			return "step";
		case "deck":
			return "slide";
		case "mosaic":
			return "ripple";
		default:
			// Books are let down onto their shelf, whatever would have laid them out.
			return card === "spine" ? "drop" : layout === "carousel" ? "slide" : "rise";
	}
}
