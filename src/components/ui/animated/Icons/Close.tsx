import { cva, type VariantProps } from "class-variance-authority";
import useAncestorHover from "@/utils/hooks/useAncestorHover.ts";
import { memo, useMemo, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import { m, type Variants } from "motion/react";
import {
	ICON_TAP_SPRING,
	ICON_HOVER_SPRING,
	useAnimatedIconMotion,
	createIconSegmentVariants,
	getIconWrapperMotionProps,
	ICON_SEGMENT_GROUP_VARIANTS,
} from "./utils/icon-motion.ts";

import type { AnimatedIconMotionProps } from "./utils/icon-motion.ts";

const closeIconVariants = cva("inline-flex shrink-0", {
	variants: { size: { xs: "size-4", sm: "size-5", md: "size-6", lg: "size-8" } },
	defaultVariants: { size: "sm" },
});

const CLOSE_LINE_1 = "M200 56 L56 200";
const CLOSE_LINE_2 = "M200 200 L56 56";

const STROKE_WIDTH = 24;

const segmentVariants = createIconSegmentVariants(0.42);

const hoverVariants: Variants = {
	rest: { scale: 1, rotate: 0, transition: ICON_HOVER_SPRING },
	tap: { scale: 0.94, rotate: 90, transition: ICON_TAP_SPRING },
	hover: { scale: 1.22, rotate: 90, transition: ICON_HOVER_SPRING },
};

const pathStyle = { transformBox: "fill-box" as const, transformOrigin: "center" };

const strokeProps = {
	fill: "none" as const,
	stroke: "currentColor",
	strokeWidth: STROKE_WIDTH,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const,
};

export type CloseIconProps = VariantProps<typeof closeIconVariants> &
	AnimatedIconMotionProps & {
		className?: string;
		/** Subtle scale pulse after the enter animation completes. */
		idlePulse?: boolean;
	};

/**
 * Decorative X (`aria-hidden`). Unlike most icons here, `animateOnHover` defaults to true.
 *
 * @example
 * ```tsx
 * <CloseIcon size="sm" />
 * ```
 */
export default memo(function CloseIcon(props: CloseIconProps): ReactNode {
	// Props
	const { size = "sm", className, noAnimation = false, animateInView = true, idlePulse = false, animateOnHover = true } = props;

	// Hooks
	const { ref, shouldAnimate, hoverEnabled, hasEntered, loopActive } = useAnimatedIconMotion({ noAnimation, animateInView, animateOnHover });
	const isGroupHovered = useAncestorHover(ref, { enabled: hoverEnabled });

	// Constants
	const segmentState = hasEntered ? "visible" : "hidden";

	// Memoized Constants
	const svgProps = useMemo(
		() =>
			getIconWrapperMotionProps({
				shouldAnimate,
				hasEntered,
				loopActive,
				idlePulse,
				originX: "128px",
				originY: "128px",
			}),
		[shouldAnimate, hasEntered, idlePulse, loopActive],
	);

	return noAnimation ? (
		<span ref={ref} className={cn(closeIconVariants({ size }), className)}>
			<svg aria-hidden viewBox="0 0 256 256" fill="none" className="size-full">
				<g>
					<path d={CLOSE_LINE_1} style={pathStyle} {...strokeProps} />
					<path d={CLOSE_LINE_2} style={pathStyle} {...strokeProps} />
				</g>
			</svg>
		</span>
	) : (
		<m.span
			animate={hoverEnabled && isGroupHovered ? "hover" : "rest"}
			className={cn(closeIconVariants({ size }), className)}
			variants={hoverEnabled ? hoverVariants : undefined}
			whileHover={hoverEnabled ? "hover" : undefined}
			whileTap={hoverEnabled ? "tap" : undefined}
			initial="rest"
			ref={ref}
		>
			<m.svg aria-hidden viewBox="0 0 256 256" fill="none" className="size-full" {...svgProps}>
				{shouldAnimate ? (
					<m.g variants={ICON_SEGMENT_GROUP_VARIANTS} initial="hidden" animate={segmentState}>
						<m.path d={CLOSE_LINE_1} style={pathStyle} variants={segmentVariants} {...strokeProps} />
						<m.path d={CLOSE_LINE_2} style={pathStyle} variants={segmentVariants} {...strokeProps} />
					</m.g>
				) : (
					<g>
						<path d={CLOSE_LINE_1} style={pathStyle} {...strokeProps} />
						<path d={CLOSE_LINE_2} style={pathStyle} {...strokeProps} />
					</g>
				)}
			</m.svg>
		</m.span>
	);
});
