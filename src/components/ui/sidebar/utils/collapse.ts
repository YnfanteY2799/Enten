import { SIDEBAR_WIDTH } from "./motion.ts";

import type { EntranceName } from "./entrance.ts";
import type { Transition } from "motion/react";

export type CollapsePreset = Exclude<EntranceName, "scene">;

export const COLLAPSED_WIDTH = SIDEBAR_WIDTH.collapsed;
export const EXPANDED_WIDTH = SIDEBAR_WIDTH.expanded;

/** Near-zero slack for treating the width motion value as settled. */
export const WIDTH_SETTLE = 0.75;

/** Reduced-motion collapse stays instant. */
export const COLLAPSE_INSTANT: Transition = { duration: 0 };

/**
 * Width transition for a pointer-initiated collapse / expand.
 * Every preset is a spring so the rail can overshoot a little; bounce and
 * visualDuration keep each entrance family distinct without easing curves.
 */
export function collapseWidthTransition(preset: CollapsePreset, instant: boolean): Transition {
	if (instant) return COLLAPSE_INSTANT;
	switch (preset) {
		case "shoji":
			return { type: "spring", visualDuration: 0.42, bounce: 0.18 };
		case "katana":
			return { type: "spring", visualDuration: 0.22, bounce: 0.28 };
		case "sakura-scatter":
			return { type: "spring", visualDuration: 0.4, bounce: 0.36 };
		case "goo":
			return { type: "spring", visualDuration: 0.48, bounce: 0.42 };
		case "neon":
			return { type: "spring", visualDuration: 0.28, bounce: 0.38 };
		case "ink":
			return { type: "spring", visualDuration: 0.36, bounce: 0.26 };
		case "none":
			return { type: "spring", visualDuration: 0.32, bounce: 0.3 };
		default:
			return { type: "spring", visualDuration: 0.34, bounce: 0.32 };
	}
}

export type CollapseLabelFrom = { x: number; y: number; rotate: number; skewX: number; scale: number };

export function collapseLabelFrom(preset: CollapsePreset, index: number): CollapseLabelFrom {
	switch (preset) {
		case "shoji":
			return { x: -20, y: 0, rotate: 0, skewX: 0, scale: 0.96 };
		case "sakura-scatter": {
			const dir = (index % 5) - 2;
			return { x: dir * 14, y: -18 - (index % 3) * 5, rotate: dir * 8, skewX: 0, scale: 0.9 };
		}
		case "katana":
			return { x: 16, y: -8, rotate: 0, skewX: -8, scale: 0.94 };
		case "goo":
			return { x: 0, y: -22, rotate: 0, skewX: 0, scale: 0.84 };
		case "neon":
			return { x: 0, y: 12, rotate: 0, skewX: 0, scale: 0.92 };
		case "ink":
			return { x: 0, y: 12, rotate: 0, skewX: 0, scale: 0.94 };
		case "none":
			return { x: -6, y: 0, rotate: 0, skewX: 0, scale: 0.96 };
		default:
			return { x: 12, y: 0, rotate: 0, skewX: 0, scale: 0.94 };
	}
}

export function collapseLabelDelay(preset: CollapsePreset, index: number, expanding: boolean): number {
	const stagger = preset === "katana" ? 0.028 : preset === "shoji" || preset === "sakura-scatter" || preset === "goo" ? 0.04 : 0.032;
	const start = expanding ? 0.04 : 0;
	return start + index * stagger;
}

export function collapseLabelTransition(preset: CollapsePreset, instant: boolean, delay: number): Transition {
	if (instant) return COLLAPSE_INSTANT;
	switch (preset) {
		case "sakura-scatter":
			return { type: "spring", visualDuration: 0.34, bounce: 0.4, delay };
		case "goo":
			return { type: "spring", visualDuration: 0.4, bounce: 0.46, delay };
		case "shoji":
			return { type: "spring", visualDuration: 0.32, bounce: 0.2, delay };
		case "katana":
			return { type: "spring", visualDuration: 0.18, bounce: 0.3, delay };
		case "neon":
			return { type: "spring", visualDuration: 0.24, bounce: 0.42, delay };
		default:
			return { type: "spring", visualDuration: 0.28, bounce: 0.34, delay };
	}
}

export function isWidthSettled(width: number, collapsed: boolean): boolean {
	const target = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;
	return Math.abs(width - target) < WIDTH_SETTLE;
}
