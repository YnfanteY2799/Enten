import { useInView, useReducedMotion, type MotionProps, type SVGMotionProps, type Transition, type Variants } from "motion/react";
import useHoverCapable from "@/utils/hooks/useHoverCapable.ts";
import { useRef, useState, useSyncExternalStore } from "react";

import { MOTION_EASE_SMOOTH, SPRING_SOFT, SPRING_SNAPPY } from "@/components/ui/animated/shared/motion-presets.ts";

/** Shared springs / easings for animated icons — tune here rather than per-glyph. */
export const ICON_ENTER_SPRING: Transition = { ...SPRING_SOFT, stiffness: 280, damping: 30, mass: 0.9 };
export const ICON_HOVER_SPRING: Transition = { type: "spring", duration: 0.42, bounce: 0.38 };
export const ICON_TAP_SPRING: Transition = SPRING_SNAPPY;
export const ICON_ENTER_TRANSITION: Transition = { type: "spring", duration: 0.34, bounce: 0 };
export const ICON_DRAW_EASE = MOTION_EASE_SMOOTH;

/** Motion knobs shared by every animated icon in this folder. */
export type AnimatedIconMotionProps = {
	/** Fully static SVG — no draw-in, hover, or tap motion (for tables / dense UI). */
	noAnimation?: boolean;
	/** Play draw-in when the icon enters the viewport. @default true */
	animateInView?: boolean;
	/** Lift / scale / glow on hover and press. Default varies per icon (often false). */
	animateOnHover?: boolean;
	/** Per-path stroke draw-in on enter. Default false — compositor opacity/scale only (list-safe). */
	drawPath?: boolean;
};

const visibilityListeners = new Set<() => void>();

function notifyVisibility(): void {
	for (const listener of visibilityListeners) listener();
}

function subscribeDocumentVisible(onStoreChange: () => void): () => void {
	if (visibilityListeners.size === 0) document.addEventListener("visibilitychange", notifyVisibility);
	visibilityListeners.add(onStoreChange);
	return () => {
		visibilityListeners.delete(onStoreChange);
		if (visibilityListeners.size === 0) document.removeEventListener("visibilitychange", notifyVisibility);
	};
}

function getDocumentVisibleSnapshot(): boolean {
	return document.visibilityState === "visible";
}

function getDocumentVisibleServerSnapshot(): boolean {
	return true;
}

function useDocumentVisible(): boolean {
	return useSyncExternalStore(subscribeDocumentVisible, getDocumentVisibleSnapshot, getDocumentVisibleServerSnapshot);
}

/**
 * Viewport enter + hover gating for icons.
 * Hover stays off when `prefers-reduced-motion` or the pointer can't hover (touch).
 * `hasEntered` latches on first intersection so leave-view does not replay draw-in.
 * `loopActive` is true only while the icon is on screen and the tab is visible.
 */
export function useAnimatedIconMotion({
	inViewAmount = 0.6,
	noAnimation = false,
	animateInView = true,
	animateOnHover = false,
}: AnimatedIconMotionProps & { inViewAmount?: number }) {
	// Refs
	const ref = useRef<HTMLSpanElement>(null);

	// State
	const [everEntered, setEverEntered] = useState<boolean>(false);

	// Hooks
	const prefersReducedMotion = useReducedMotion();
	const canHover = useHoverCapable();
	const isInView = useInView(ref, { once: false, amount: inViewAmount });
	const docVisible = useDocumentVisible();

	if (isInView && !everEntered) setEverEntered(true);

	// Constants
	const reduce = Boolean(prefersReducedMotion);
	const shouldAnimate = !noAnimation && animateInView && !reduce;
	const hoverEnabled = !noAnimation && animateOnHover && !reduce && canHover;
	const hasEntered = !shouldAnimate || everEntered;
	const loopActive = hasEntered && isInView && docVisible;

	return { ref, shouldAnimate, hoverEnabled, hasEntered, loopActive, reduce };
}

/** Lift / tap wiring for the outer `m.span` — `variants` needs `rest`, `hover` and `tap` keys. */
export function getIconHoverMotionProps(hoverEnabled: boolean, isGroupHovered: boolean, variants: Variants): MotionProps {
	return {
		animate: hoverEnabled && isGroupHovered ? "hover" : "rest",
		variants: hoverEnabled ? variants : undefined,
		whileHover: hoverEnabled ? "hover" : undefined,
		whileTap: hoverEnabled ? "tap" : undefined,
		initial: "rest",
	};
}

/** Enter wiring for a node that animates itself. Off → mounts settled, no `hidden` frame. */
export function getIconRevealMotionProps(shouldAnimate: boolean, hasEntered: boolean, variants: Variants): MotionProps {
	if (!shouldAnimate) return { initial: false };
	return { variants, initial: "hidden", animate: hasEntered ? "visible" : "hidden" };
}

const ICON_OPACITY_ENTER: Transition = { duration: 0.12, ease: ICON_DRAW_EASE };
const ICON_POP_TRANSITION: Transition = { type: "spring", duration: 0.55, bounce: 0.55 };

const COMPOSITOR_SEGMENT_VARIANTS: Variants = {
	hidden: { opacity: 0, scale: 0.4 },
	visible: { opacity: 1, scale: 1, transition: { opacity: ICON_OPACITY_ENTER, scale: ICON_POP_TRANSITION } },
};

/** Segment enter variants. Pass `drawPath: false` in a long list — pathLength can thrash layout. */
export function createIconSegmentVariants(pathLengthDuration = 0.55, drawPath = true): Variants {
	return !drawPath
		? COMPOSITOR_SEGMENT_VARIANTS
		: {
				hidden: { pathLength: 0, opacity: 0 },
				visible: {
					opacity: 1,
					pathLength: 1,
					transition: {
						opacity: ICON_OPACITY_ENTER,
						pathLength: { duration: pathLengthDuration + 0.32, ease: ICON_DRAW_EASE },
					},
				},
			};
}

export const ICON_SEGMENT_GROUP_VARIANTS: Variants = { visible: { transition: { staggerChildren: 0.14, delayChildren: 0.06 } }, hidden: {} };

type IconWrapperMotionOptions = {
	shouldAnimate: boolean;
	hasEntered: boolean;
	/** When false, idle pulse holds the rest scale (offscreen / hidden tab). @default true */
	loopActive?: boolean;
	idlePulse?: boolean;
	idlePulseScale?: number;
	originX: number | string;
	originY: number | string;
	enterTransition?: Transition;
	initialScale?: number;
};

/** Compositor-friendly wrapper enter — scale + opacity only (no filter blur). */
export function getIconWrapperMotionProps({
	originX,
	originY,
	hasEntered,
	shouldAnimate,
	loopActive = true,
	idlePulse = false,
	initialScale = 1,
	idlePulseScale = 1.03,
	enterTransition = ICON_ENTER_TRANSITION,
}: IconWrapperMotionOptions): SVGMotionProps<SVGSVGElement> {
	if (!shouldAnimate) return {};

	const pulse = idlePulse && loopActive;
	const hidden = { scale: initialScale, opacity: 0 };
	const visible = pulse ? { scale: [1, idlePulseScale, 1], opacity: 1 } : { scale: 1, opacity: 1 };

	return {
		initial: hidden,
		style: { originX, originY },
		animate: hasEntered ? visible : hidden,
		transition:
			hasEntered && pulse
				? { scale: { duration: 2.8, repeat: Infinity, ease: "easeInOut" }, opacity: ICON_OPACITY_ENTER }
				: { scale: enterTransition, opacity: ICON_OPACITY_ENTER },
	};
}

/** Path enter for filled brand marks — `drawPath` strokes the outline; otherwise opacity/scale only. */
export function getSocialPathMotionProps(shouldAnimate: boolean, hasEntered: boolean, drawPath = false): SVGMotionProps<SVGPathElement> {
	if (!shouldAnimate) return {};

	return drawPath
		? {
				initial: { pathLength: 0, opacity: 0 },
				animate: hasEntered ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 },
				transition: {
					opacity: ICON_OPACITY_ENTER,
					pathLength: { duration: 0.9, ease: ICON_DRAW_EASE, delay: 0.08 },
				},
			}
		: {
				initial: { opacity: 0, scale: 0.4 },
				animate: hasEntered ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.4 },
				transition: { opacity: ICON_OPACITY_ENTER, scale: ICON_POP_TRANSITION },
				style: { transformBox: "fill-box", transformOrigin: "center" },
			};
}
