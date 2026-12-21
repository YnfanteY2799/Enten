import { EASE_OUT_STRONG, SIDEBAR_WIDTH } from "./motion.ts";

import type { EntranceName } from "@/types/common.ts";
import type { Transition } from "motion/react";

export type CollapsePreset = Exclude<EntranceName, "scene">;

export const COLLAPSED_WIDTH = SIDEBAR_WIDTH.collapsed;
export const EXPANDED_WIDTH = SIDEBAR_WIDTH.expanded;

/** Near-zero slack for treating the width motion value as settled. */
const WIDTH_SETTLE = 0.75;

/** Reduced-motion collapse stays instant. */
const COLLAPSE_INSTANT: Transition = { duration: 0 };

/** How long the panel takes per entrance family; the family's character is in the labels. */
const WIDTH_DURATION: Record<CollapsePreset, number> = {
	"sakura-scatter": 0.36,
	katana: 0.24,
	shoji: 0.38,
	subtle: 0.32,
	none: 0.3,
	neon: 0.28,
	ink: 0.34,
	goo: 0.38,
};

/**
 * Width transition for a collapse / expand. A spring, so a reversal mid-way keeps its speed; it ends at the
 * last half pixel, which is when the page art and the scene may redraw.
 *
 * Trap: no bounce. The panel's content is exactly `EXPANDED_WIDTH` wide, so any overshoot opens a bare
 * strip beside it and shoves the whole page back and forth.
 */
export function collapseWidthTransition(preset: CollapsePreset, instant: boolean): Transition {
	return instant ? COLLAPSE_INSTANT : { type: "spring", visualDuration: WIDTH_DURATION[preset], bounce: 0, restDelta: 0.5, restSpeed: 20 };
}

type CollapseLabelFrom = { x: number; y: number; rotate: number; skewX: number; scale: number };

/**
 * Where a label starts on expand.
 * Trap: keep `y` within about 11px. The row clips its label, so a longer drop shows half-cut words.
 */
export function collapseLabelFrom(preset: CollapsePreset, index: number): CollapseLabelFrom {
	switch (preset) {
		case "shoji":
			return { x: -20, y: 0, rotate: 0, skewX: 0, scale: 0.96 };
		case "sakura-scatter": {
			const dir = (index % 5) - 2;
			return { x: dir * 8, y: -7 - (index % 3) * 2, rotate: dir * 5, skewX: 0, scale: 0.9 };
		}
		case "katana":
			return { x: 16, y: -8, rotate: 0, skewX: -8, scale: 0.94 };
		case "goo":
			return { x: 0, y: -10, rotate: 0, skewX: 0, scale: 0.9 };
		case "neon":
			return { x: 0, y: 9, rotate: 0, skewX: 0, scale: 0.92 };
		case "ink":
			return { x: 0, y: 9, rotate: 0, skewX: 0, scale: 0.94 };
		case "none":
			return { x: -6, y: 0, rotate: 0, skewX: 0, scale: 0.96 };
		default:
			return { x: 12, y: 0, rotate: 0, skewX: 0, scale: 0.94 };
	}
}

/** Labels leave together and quickly: the panel is already closing over them. */
export const LABEL_EXIT: Transition = { duration: 0.1, ease: EASE_OUT_STRONG };

/** Last delay in the label cascade, so a long nav finishes with the panel instead of after it. */
const LABEL_SPREAD = 0.14;

export function collapseLabelDelay(preset: CollapsePreset, index: number): number {
	return 0.03 + Math.min(index * (preset === "katana" ? 0.01 : 0.014), LABEL_SPREAD);
}

export function collapseLabelTransition(preset: CollapsePreset, delay: number): Transition {
	switch (preset) {
		case "sakura-scatter":
			return { type: "spring", visualDuration: 0.32, bounce: 0.2, delay };
		case "goo":
			return { type: "spring", visualDuration: 0.34, bounce: 0.24, delay };
		case "katana":
			return { type: "spring", visualDuration: 0.18, bounce: 0.1, delay };
		case "neon":
			return { type: "spring", visualDuration: 0.22, bounce: 0.14, delay };
		case "shoji":
			return { type: "spring", visualDuration: 0.3, bounce: 0, delay };
		default:
			return { type: "spring", visualDuration: 0.26, bounce: 0.08, delay };
	}
}

export function isWidthSettled(width: number, collapsed: boolean): boolean {
	const target = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;
	return Math.abs(width - target) < WIDTH_SETTLE;
}
