import { useSettingsSlice, type BlurEffects, type BlurLevel } from "@/stores/settingsStore.ts";
import { useReducedMotion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { platformInfoOptions, type PlatformName } from "@/api/Platform/index.ts";

/** D-60 strengths, in pixels. */
export const BLUR_PX: Readonly<Record<BlurLevel, number>> = { small: 4, medium: 8, high: 14 };

/** A guess from the user agent, used until `platform_info` answers and where it cannot (the browser preview). */
function guessPlatform(): PlatformName {
	if (typeof navigator === "undefined") return "other";
	const agent = navigator.userAgent;
	if (/Windows/.test(agent)) return "windows";
	if (/Mac OS X|Macintosh/.test(agent)) return "macos";
	if (/Linux/.test(agent) && !/Android/.test(agent)) return "linux";
	return "other";
}

/** The platform `platform_info` reports, or the user-agent guess while it is loading or unavailable. */
export function usePlatform(): PlatformName {
	const { data } = useQuery(platformInfoOptions);
	return data?.platform ?? guessPlatform();
}

/** Whether `effects` draws blur on `platform`, before Reduce motion is applied: `auto` is on for Windows and macOS only (D-59 e). */
export function blurOn(effects: BlurEffects, platform: PlatformName): boolean {
	return effects === "on" || (effects === "auto" && (platform === "windows" || platform === "macos"));
}

/**
 * The blur radius a transition copy may use, or `null` when no blurred layer may exist at all: blur effects off, `auto` on Linux, or
 * the system asking for reduced motion (D-59 d, D-60 d). `auto` follows `platform_info` (D-59 e).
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
	const platform = usePlatform();

	if (reduced || !blurOn(value.blurEffects, platform)) return null;
	return BLUR_PX[value.blurLevel] ?? BLUR_PX.high;
}
