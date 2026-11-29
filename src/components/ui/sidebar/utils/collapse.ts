import { EASE_IN_OUT, EASE_OUT, SIDEBAR_WIDTH } from "./motion.ts";

import type { EntranceName } from "./entrance.ts";
import type { Transition } from "motion/react";

export type CollapsePreset = Exclude<EntranceName, "scene">;

export const COLLAPSED_WIDTH = SIDEBAR_WIDTH.collapsed;
export const EXPANDED_WIDTH = SIDEBAR_WIDTH.expanded;

/** Near-zero slack for treating the width motion value as settled. */
export const WIDTH_SETTLE = 0.75;

/** Keyboard / reduced-motion collapse stays instant — ⌘B is a frequent shortcut. */
export const COLLAPSE_INSTANT: Transition = { duration: 0 };

/**
 * Width transition for a pointer-initiated collapse / expand.
 * Springs are used where the matching entrance is springy (goo, sakura, neon);
 * morph-like presets use ease-in-out; the rest use the strong ease-out.
 */
export function collapseWidthTransition(preset: CollapsePreset, instant: boolean): Transition {
	if (instant) return COLLAPSE_INSTANT;
	switch (preset) {
		case "shoji":
			return { duration: 0.52, ease: EASE_IN_OUT };
		case "katana":
			return { duration: 0.3, ease: EASE_OUT };
		case "sakura-scatter":
			return { type: "spring", stiffness: 280, damping: 32, mass: 0.9 };
		case "goo":
			return { type: "spring", stiffness: 360, damping: 26, mass: 0.85 };
		case "neon":
			return { type: "spring", stiffness: 420, damping: 34, mass: 0.8 };
		case "ink":
			return { duration: 0.48, ease: EASE_OUT };
		case "none":
			return { duration: 0.36, ease: EASE_OUT };
		default:
			return { duration: 0.42, ease: EASE_OUT };
	}
}

export type CollapseLabelFrom = { x: number; y: number; rotate: number; skewX: number; scale: number };

export function collapseLabelFrom(preset: CollapsePreset, index: number): CollapseLabelFrom {
	switch (preset) {
		case "shoji":
			return { x: -16, y: 0, rotate: 0, skewX: 0, scale: 1 };
		case "sakura-scatter": {
			const dir = (index % 5) - 2;
			return { x: dir * 10, y: -12 - (index % 3) * 4, rotate: dir * 5, skewX: 0, scale: 0.96 };
		}
		case "katana":
			return { x: 12, y: -6, rotate: 0, skewX: -6, scale: 1 };
		case "goo":
			return { x: 0, y: -16, rotate: 0, skewX: 0, scale: 0.9 };
		case "neon":
			return { x: 0, y: 8, rotate: 0, skewX: 0, scale: 1 };
		case "ink":
			return { x: 0, y: 8, rotate: 0, skewX: 0, scale: 1 };
		case "none":
			return { x: 0, y: 0, rotate: 0, skewX: 0, scale: 1 };
		default:
			return { x: 8, y: 0, rotate: 0, skewX: 0, scale: 1 };
	}
}

export function collapseLabelDelay(preset: CollapsePreset, index: number, expanding: boolean): number {
	const stagger = preset === "katana" ? 0.03 : preset === "shoji" || preset === "sakura-scatter" || preset === "goo" ? 0.045 : 0.035;
	const start = expanding ? 0.06 : 0;
	return start + index * stagger;
}

export function collapseLabelTransition(preset: CollapsePreset, instant: boolean, delay: number): Transition {
	if (instant) return COLLAPSE_INSTANT;
	if (preset === "sakura-scatter" || preset === "goo") {
		return { type: "spring", stiffness: 300, damping: 28, mass: 0.85, delay };
	}
	if (preset === "shoji") return { duration: 0.36, ease: EASE_IN_OUT, delay };
	if (preset === "katana") return { duration: 0.22, ease: EASE_OUT, delay };
	return { duration: 0.3, ease: EASE_OUT, delay };
}

export function isWidthSettled(width: number, collapsed: boolean): boolean {
	const target = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH;
	return Math.abs(width - target) < WIDTH_SETTLE;
}
