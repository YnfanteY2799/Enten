import { cva, type VariantProps } from "class-variance-authority";
import { m, type Transition, type Variants } from "motion/react";
import useAncestorHover from "@/utils/hooks/useAncestorHover.ts";
import { memo, useMemo, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import {
	ICON_TAP_SPRING,
	ICON_ENTER_SPRING,
	ICON_HOVER_SPRING,
	useAnimatedIconMotion,
	createIconSegmentVariants,
	getIconWrapperMotionProps,
	ICON_SEGMENT_GROUP_VARIANTS,
	type AnimatedIconMotionProps,
} from "./utils/icon-motion.ts";

const directionalCaretVariants = cva("inline-flex shrink-0", {
	variants: { size: { xs: "size-4", sm: "size-5", md: "size-6", lg: "size-8" } },
	defaultVariants: { size: "sm" },
});

const dirSpring: Transition = { type: "spring", stiffness: 380, damping: 28, mass: 0.6 };

const CARET_POINTS = "96 48 176 128 96 208";
const VIEW_CENTER = 128;
const STROKE_WIDTH = 24;

export type CaretDirection = "up" | "down" | "left" | "right";

/** Base glyph points right; rotate clockwise per direction. */
const DIR_ROTATION: Record<CaretDirection, number> = { right: 0, down: 90, left: 180, up: 270 };

const segmentVariants = createIconSegmentVariants(0.48);

const hoverVariants: Variants = {
	rest: { scale: 1, y: 0, transition: ICON_HOVER_SPRING },
	tap: { scale: 0.96, y: 0, transition: ICON_TAP_SPRING },
	hover: { scale: 1.22, y: -5, transition: ICON_HOVER_SPRING },
};

const pathStyle = { transformBox: "fill-box" as const, transformOrigin: "center" };

const strokeProps = {
	fill: "none" as const,
	stroke: "currentColor",
	strokeWidth: STROKE_WIDTH,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const,
};

export type DirectionalCaretProps = VariantProps<typeof directionalCaretVariants> &
	AnimatedIconMotionProps & {
		className?: string;
		/** Caret direction. Glyph is authored pointing right; we rotate from there. @default "right" */
		dir?: CaretDirection;
		/** Subtle scale pulse after the enter animation completes. */
		idlePulse?: boolean;
	};

function CaretGlyph({ shouldAnimate, segmentState }: { shouldAnimate: boolean; segmentState: "visible" | "hidden" }): ReactNode {
	return !shouldAnimate ? (
		<polyline points={CARET_POINTS} style={pathStyle} {...strokeProps} />
	) : (
		<m.g variants={ICON_SEGMENT_GROUP_VARIANTS} initial="hidden" animate={segmentState}>
			<m.polyline points={CARET_POINTS} style={pathStyle} variants={segmentVariants} {...strokeProps} />
		</m.g>
	);
}

/**
 * Decorative caret (`aria-hidden`). Changing `dir` spring-rotates the glyph; hover is off by default.
 *
 * @example
 * ```tsx
 * <DirectionalCaret dir="down" />
 * ```
 */
export default memo(function DirectionalCaret(props: DirectionalCaretProps): ReactNode {
	// Props
	const { size = "sm", className, dir = "right", noAnimation = false, animateInView = true, idlePulse = false, animateOnHover = false } = props;

	// Hooks
	const { ref, shouldAnimate, hoverEnabled, hasEntered, loopActive } = useAnimatedIconMotion({ noAnimation, animateInView, animateOnHover });
	const isGroupHovered = useAncestorHover(ref, { enabled: hoverEnabled });

	// Constants
	const segmentState = hasEntered ? "visible" : "hidden";
	const rotation = DIR_ROTATION[dir];

	// Memoized Constants
	const svgProps = useMemo(
		() =>
			getIconWrapperMotionProps({
				idlePulse,
				loopActive,
				hasEntered,
				shouldAnimate,
				idlePulseScale: 1.035,
				originX: `${VIEW_CENTER}px`,
				originY: `${VIEW_CENTER}px`,
				enterTransition: ICON_ENTER_SPRING,
			}),
		[shouldAnimate, hasEntered, idlePulse, loopActive],
	);

	return noAnimation ? (
		<span ref={ref} className={cn(directionalCaretVariants({ size }), className)}>
			<svg aria-hidden viewBox="0 0 256 256" fill="none" className="size-full">
				{/* SVG rotate(cx,cy) — CSS origin + fill-box flings left/up/down out of the viewBox. */}
				<g transform={`rotate(${String(rotation)} ${String(VIEW_CENTER)} ${String(VIEW_CENTER)})`}>
					<CaretGlyph shouldAnimate={false} segmentState="visible" />
				</g>
			</svg>
		</span>
	) : (
		<m.span
			className={cn(directionalCaretVariants({ size }), className)}
			animate={hoverEnabled && isGroupHovered ? "hover" : "rest"}
			variants={hoverEnabled ? hoverVariants : undefined}
			whileHover={hoverEnabled ? "hover" : undefined}
			whileTap={hoverEnabled ? "tap" : undefined}
			initial="rest"
			ref={ref}
		>
			<m.svg aria-hidden viewBox="0 0 256 256" fill="none" className="size-full" {...svgProps}>
				<m.g
					animate={{ rotate: rotation }}
					transition={dirSpring}
					style={{ transformOrigin: `${String(VIEW_CENTER)}px ${String(VIEW_CENTER)}px`, transformBox: "view-box" }}
				>
					<CaretGlyph shouldAnimate={shouldAnimate} segmentState={segmentState} />
				</m.g>
			</m.svg>
		</m.span>
	);
});
