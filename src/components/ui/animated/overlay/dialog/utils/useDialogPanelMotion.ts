import { useMemo } from "react";
import {
	getAnimationVariants,
	getExitTransition,
	getSpringConfig,
	reducedMotionTransition,
	resolveDrawerMobilePosition,
	type AnimationVariant,
	type ModalPosition,
} from "@/components/ui/animated/overlay/dialog/utils.ts";
import type { Transition } from "motion/react";

type DialogPanelMotion = {
	effectiveAnimation: AnimationVariant;
	springConfig: Transition;
	exitTransition: Transition;
	animationVariant: ReturnType<typeof getAnimationVariants>;
};

/** Motion presets shared by the drawer and modal shells; `reduceMotion` forces the `none` preset. */
export function useDialogPanelMotion(animation: AnimationVariant, reduceMotion: boolean, isDrawer: boolean, position: ModalPosition): DialogPanelMotion {
	const effectiveAnimation = reduceMotion ? "none" : animation;

	const springConfig = useMemo(
		() => (reduceMotion ? reducedMotionTransition : getSpringConfig(effectiveAnimation, isDrawer)),
		[effectiveAnimation, reduceMotion, isDrawer],
	);

	const exitTransition = useMemo(
		() => (reduceMotion ? reducedMotionTransition : getExitTransition(effectiveAnimation, isDrawer)),
		[reduceMotion, effectiveAnimation, isDrawer],
	);

	const animationVariant = useMemo(
		() => getAnimationVariants(isDrawer ? resolveDrawerMobilePosition(position) : position, isDrawer, effectiveAnimation),
		[isDrawer, position, effectiveAnimation],
	);

	return { effectiveAnimation, springConfig, exitTransition, animationVariant };
}
