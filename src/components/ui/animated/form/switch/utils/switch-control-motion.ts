import type { SwitchMotionConfig } from "@/components/ui/animated/form/switch/utils/switch-motion.ts";
import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
import { cn } from "@/utils/functions/helpers.ts";

/** Stable keyframes so derived `shake` does not restart the nudge every render. */
export const SWITCH_SHAKE_X: Array<number> = [0, -3, 3, -2, 0];

export function switchButtonClassName(args: {
	readOnly: boolean;
	busy: boolean;
	effectiveState: FormControlState;
	metricsTrack: string;
}): string {
	return cn(
		"peer relative inline-flex shrink-0 cursor-pointer items-center rounded-full border border-transparent outline-none",
		"focus-visible:ring-3 focus-visible:ring-ring/50",
		"disabled:cursor-not-allowed disabled:opacity-60",
		args.readOnly && "cursor-default",
		args.busy && "cursor-wait",
		args.effectiveState === "success" && "border-green-600/60 ring-3 ring-green-600/20 dark:border-green-500/60 dark:ring-green-500/25",
		args.effectiveState === "error" && "border-destructive/60 ring-3 ring-destructive/20 dark:border-destructive/50 dark:ring-destructive/40",
		args.metricsTrack,
	);
}

export function switchButtonAnimate(
	staticMotion: boolean,
	squish: boolean,
	shake: boolean,
	motion: SwitchMotionConfig,
): { scale: number; x: number | Array<number> } | undefined {
	if (staticMotion) return undefined;
	return {
		scale: squish ? motion.pressScale : 1,
		x: shake ? SWITCH_SHAKE_X : 0,
	};
}

export function switchButtonTransition(staticMotion: boolean, motion: SwitchMotionConfig): SwitchMotionConfig["press"] | { scale: SwitchMotionConfig["press"]; x: SwitchMotionConfig["shake"] } {
	return staticMotion ? motion.press : { scale: motion.press, x: motion.shake };
}

export function switchDataState(checked: boolean): "checked" | "unchecked" {
	return checked ? "checked" : "unchecked";
}

export function switchHiddenValue(checked: boolean): "true" | "false" {
	return checked ? "true" : "false";
}

export function switchTrackFillOpacity(checked: boolean): number {
	return checked ? 1 : 0;
}


