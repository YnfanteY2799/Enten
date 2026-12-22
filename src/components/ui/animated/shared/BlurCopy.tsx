import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { cn } from "@/utils/functions/helpers.ts";
import useBlurPx from "@/utils/hooks/useBlurPx.ts";
import { m, PresenceContext } from "motion/react";
import { useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";

type BlurCopyProps = {
	/** The same content as the sharp element it lies over. */
	children: ReactNode;
	/** Seconds. Match the sharp element's own entrance. */
	duration?: number;
	delay?: number;
	className?: string;
	style?: CSSProperties;
};

/**
 * A still, pre-blurred copy laid over a small element as it comes in: only its opacity fades, from 1 to 0, and it unmounts when gone
 * (D-59 c, D-60 b). Put it inside a `relative` box holding the sharp content. Nothing is drawn when blur is off (`useBlurPx`), or when
 * the element shows without an entrance (inside `AnimatePresence initial={false}` on first render).
 *
 * Why not animate `filter: blur()`: a moving radius repaints every frame and costs more the bigger the area; a still copy is drawn once.
 * Why motion: the copy shares the sharp element's frame clock, so the two stay in step when the first frames are busy (the Splash).
 * Trap: cards, badges and titles only, never the whole window.
 *
 * @example
 * ```tsx
 * <span className="relative">
 *   ENTEN
 *   <BlurCopy duration={0.85} delay={0.85}>ENTEN</BlurCopy>
 * </span>
 * ```
 */
export default function BlurCopy({ children, duration = 0.4, delay = 0, className, style }: BlurCopyProps): ReactNode {
	// Hooks
	const px = useBlurPx();
	const presence = useContext(PresenceContext);

	// State
	const [gone, setGone] = useState<boolean>(false);
	// Read once, on mount: an element shown without its entrance never gets a copy.
	const [skipped] = useState<boolean>(() => presence?.initial === false);
	const shown = px !== null && !gone && !skipped;

	// Effects
	// Removed even if motion never reports the end (a tab in the background, an interrupted mount).
	useEffect(() => {
		if (!shown) return;
		const timer = window.setTimeout(() => setGone(true), (duration + delay) * 1000 + 600);
		return (): void => window.clearTimeout(timer);
	}, [shown, duration, delay]);

	if (!shown) return null;

	return (
		<m.span
			aria-hidden
			inert
			initial={{ opacity: 1 }}
			animate={{ opacity: 0 }}
			transition={{ duration, delay, ease: MOTION_EASE_SMOOTH }}
			onAnimationComplete={(): void => setGone(true)}
			className={cn("pointer-events-none absolute inset-0 select-none", className)}
			style={{ ...style, filter: `blur(${px}px)` }}
		>
			{children}
		</m.span>
	);
}
