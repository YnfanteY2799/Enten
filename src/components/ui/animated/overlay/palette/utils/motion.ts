import {
	DEFAULT_DROPDOWN_STAGGER_ITEM_LIMIT,
	MOTION_EASE_DRAWER,
	MOTION_EASE_SMOOTH,
	REDUCED_FADE_ENTER,
	REDUCED_FADE_EXIT,
	MOTION_EASE_EXIT,
	MOTION_DURATION,
	MOTION_EASE_OUT,
	SPRING_SNAPPY,
	SPRING_BOUNCE,
	MOTION_SCALE,
	SPRING_SOFT,
	SPRING_POP,
} from "@/components/ui/animated/shared/motion-presets.ts";

import type { Transition } from "motion/react";

export type CommandPaletteAnimation = (typeof COMMAND_PALETTE_ANIMATIONS)[number];
export type CommandPaletteBackdrop = (typeof COMMAND_PALETTE_BACKDROPS)[number];

const COMMAND_PALETTE_ANIMATIONS = ["snappy", "fade", "pop", "lift", "scale", "blur", "bounce", "none"] as const;
export const COMMAND_ROW_STAGGER_LIMIT = DEFAULT_DROPDOWN_STAGGER_ITEM_LIMIT;
const COMMAND_PALETTE_BACKDROPS = ["blur", "dim", "none"] as const;

/** Full-list reflow while typing. Above this, matches fade in and the rest swap. */
export const FILTER_MOTION_LIMIT = 24;

type PanelPose = { opacity: number; scale: number; filter?: string; y: number | string };

const FILTER_SPRING: Transition = { restDelta: 0.001, type: "spring", stiffness: 260, damping: 28, mass: 0.8 };
const EXIT_TWEEN: Transition = { duration: MOTION_DURATION.exitQuick, ease: MOTION_EASE_EXIT };
const BLUR_TWEEN: Transition = { duration: MOTION_DURATION.enter, ease: MOTION_EASE_SMOOTH };
const PANEL_OPEN_BLUR: PanelPose = { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" };
const FILTER_ENTER: Transition = { duration: 0.24, ease: MOTION_EASE_SMOOTH };
const SHEET_ENTER: Transition = { duration: 0.22, ease: MOTION_EASE_DRAWER };
const FILTER_EXIT: Transition = { duration: 0.28, ease: MOTION_EASE_SMOOTH };
const SHEET_EXIT: Transition = { duration: 0.18, ease: MOTION_EASE_DRAWER };
const ROW_TWEEN: Transition = { duration: 0.16, ease: MOTION_EASE_OUT };
const DRAWER_CLOSED_REDUCED: PanelPose = { opacity: 0, y: 0, scale: 1 };
const DRAWER_CLOSED: PanelPose = { opacity: 1, y: "100%", scale: 1 };
const DRAWER_OPEN: PanelPose = { opacity: 1, y: 0, scale: 1 };
const PANEL_OPEN: PanelPose = { opacity: 1, y: 0, scale: 1 };

/** Bottom sheet. Reduced motion fades in place instead of traveling. */
export function drawerClosedPose(reduce: boolean): PanelPose {
	return reduce ? DRAWER_CLOSED_REDUCED : DRAWER_CLOSED;
}

export function drawerOpenPose(): PanelPose {
	return DRAWER_OPEN;
}

/** Closed pose for one preset. Reduced motion and `none` drop travel and blur. */
export function panelClosedPose(animation: CommandPaletteAnimation, reduce: boolean): PanelPose {
	if (reduce || animation === "none") return { opacity: 0, y: 0, scale: 1 };
	if (animation === "pop" || animation === "scale") return { opacity: 0, y: 0, scale: MOTION_SCALE.spring };
	if (animation === "bounce") return { opacity: 0, y: 0, scale: MOTION_SCALE.bounce };
	if (animation === "lift") return { opacity: 0, y: 16, scale: MOTION_SCALE.menu };
	if (animation === "blur") return { opacity: 0, y: 0, scale: MOTION_SCALE.modal, filter: "blur(8px)" };
	return { opacity: 0, y: -8, scale: MOTION_SCALE.modal };
}

export function panelOpenPose(animation: CommandPaletteAnimation): PanelPose {
	return animation === "blur" ? PANEL_OPEN_BLUR : PANEL_OPEN;
}

export function panelTransition(animation: CommandPaletteAnimation, open: boolean, reduce: boolean, sheet = false): Transition {
	if (reduce || animation === "none") return open ? REDUCED_FADE_ENTER : REDUCED_FADE_EXIT;
	if (!open) return sheet ? SHEET_EXIT : EXIT_TWEEN;
	if (sheet && animation !== "pop" && animation !== "bounce") return SHEET_ENTER;
	if (animation === "pop") return SPRING_POP;
	if (animation === "bounce") return SPRING_BOUNCE;
	if (animation === "snappy") return SPRING_SNAPPY;
	if (animation === "blur") return BLUR_TWEEN;
	return SPRING_SOFT;
}

export function backdropClass(backdrop: CommandPaletteBackdrop): string {
	if (backdrop === "none") return "bg-transparent";
	if (backdrop === "dim") return "bg-background/60";
	return "bg-background/5 [-webkit-backdrop-filter:blur(12px)_saturate(140%)] [backdrop-filter:blur(12px)_saturate(140%)]";
}

export function backdropTransition(open: boolean, reduce: boolean): Transition {
	if (reduce) return open ? REDUCED_FADE_ENTER : REDUCED_FADE_EXIT;
	return { duration: open ? MOTION_DURATION.enter : MOTION_DURATION.exitQuick, ease: open ? MOTION_EASE_SMOOTH : MOTION_EASE_EXIT };
}

/** Shared highlight and list reflow. One spring so the wash and the rows settle together. */
export function highlightTransition(reduce: boolean): Transition {
	return reduce ? { duration: 0 } : FILTER_SPRING;
}

/** Survivors glide into their new slot. */
export function filterLayoutTransition(reduce: boolean): Transition {
	return reduce ? { duration: 0 } : FILTER_SPRING;
}

export function filterFadeTransition(reduce: boolean, entering: boolean): Transition {
	if (reduce) return { duration: 0 };
	return entering ? FILTER_ENTER : FILTER_EXIT;
}

export function rowEnterTransition(animation: CommandPaletteAnimation, index: number, reduce: boolean): Transition {
	if (reduce || animation === "none" || index >= COMMAND_ROW_STAGGER_LIMIT) return { duration: 0 };
	if (animation === "pop") return { ...SPRING_POP, delay: index * 0.016 };
	if (animation === "bounce") return { ...SPRING_BOUNCE, delay: index * 0.016 };
	return { ...ROW_TWEEN, delay: index * 0.016 };
}
