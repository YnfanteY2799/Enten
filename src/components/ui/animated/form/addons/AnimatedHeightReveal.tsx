import { SPRING_SOFT, MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { m, useIsPresent, useReducedMotion } from "motion/react";
import useAutoHeight from "@/utils/hooks/useAutoHeight.ts";
import { forwardRef, memo, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers";

const HEIGHT_REVEAL_TRANSITION = { layout: SPRING_SOFT, opacity: { duration: 0.22, ease: MOTION_EASE_SMOOTH } };

type AnimatedHeightRevealProps = {
	children: ReactNode;
	className?: string;
};

/**
 * Soft-spatial open/close for in-flow feedback (field errors, form alerts).
 * Height springs to the inner content box (never `auto`, never `h-full` — those
 * make the parent Resizable measure the shell and snap at the end).
 * `forwardRef` is required so AnimatePresence can run exit animations.
 *
 * @example
 * ```tsx
 * <AnimatePresence>
 *   {error ? <AnimatedHeightReveal><p>{error}</p></AnimatedHeightReveal> : null}
 * </AnimatePresence>
 * ```
 */
export const AnimatedHeightReveal = memo(
	forwardRef<HTMLDivElement, AnimatedHeightRevealProps>(function AnimatedHeightReveal({ children, className }, ref): ReactNode {
		// Hooks
		const prefersReducedMotion = Boolean(useReducedMotion());
		const isPresent = useIsPresent();
		const { ref: innerRef, height } = useAutoHeight<HTMLDivElement>([children], { includeParentBox: false, includeSelfBox: false });

		return prefersReducedMotion ? (
			<div ref={ref} className={className}>
				{children}
			</div>
		) : (
			<m.div
				ref={ref}
				layout
				exit={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				initial={{ opacity: 0 }}
				style={{ height: isPresent ? height : 0 }}
				transition={HEIGHT_REVEAL_TRANSITION}
				className={cn("w-full overflow-hidden", className)}
			>
				<div ref={innerRef} className="w-full">
					{children}
				</div>
			</m.div>
		);
	}),
);
