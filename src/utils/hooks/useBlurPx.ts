import { useSettingsSlice, type BlurEffects, type BlurLevel } from "@/stores/settingsStore.ts";
import { useReducedMotion } from "motion/react";

/** D-60 strengths, in pixels. */
export const BLUR_PX: Readonly<Record<BlurLevel, number>> = { small: 4, medium: 8, high: 14 };

/** WebKitGTK: blur can be slow on some GPUs, so `auto` leaves it off there (D-59 b). */
export function isLinuxDesktop(): boolean {
	if (typeof navigator === "undefined") return false;
	return /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
}

/** Whether `effects` draws blur on this device, before Reduce motion is applied. */
export function blurOn(effects: BlurEffects): boolean {
	return effects === "on" || (effects === "auto" && !isLinuxDesktop());
}

/**
 * The blur radius a transition copy may use, or `null` when no blurred layer may exist at all: blur effects off, `auto` on Linux, or
 * the system asking for reduced motion (D-59 d, D-60 d).
 *
 * @example
 * ```tsx
 * const px = useBlurPx();
 * return px === null ? null : <span style={{ filter: `blur(${px}px)` }} />;
 * ```
 */
export default function useBlurPx(): number | null {
	// Hooks
	const reduced = Boolean(useReducedMotion());
	const { value } = useSettingsSlice("theme");

	if (reduced || !blurOn(value.blurEffects)) return null;
	return BLUR_PX[value.blurLevel] ?? BLUR_PX.high;
}
