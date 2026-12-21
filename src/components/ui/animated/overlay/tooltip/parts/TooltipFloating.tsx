import { FloatingArrow, FloatingPortal, type FloatingContext, type UseFloatingReturn } from "@floating-ui/react";
import TooltipMeasureStrip from "@/components/ui/animated/overlay/tooltip/parts/TooltipMeasureStrip.tsx";
import TooltipTipContent from "@/components/ui/animated/overlay/tooltip/parts/TooltipTipContent.tsx";
import { AnimatePresence, m } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import {
	resolveTooltipFloatingState,
	tooltipHandlers,
	tooltipSurfaceAttributes,
} from "@/components/ui/animated/overlay/tooltip/parts/tooltip-floating-state.ts";
import {
	originFor,
	type Entry,
	type Morph,
	type TooltipMotionBundle,
	type TooltipResolvedAlign,
} from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";

import type { CSSProperties, FocusEvent, ReactNode, RefObject } from "react";

type TooltipFloatingProps = {
	entries: Array<Entry>;
	setLabelEl: (id: string, el: HTMLElement | null) => void;
	portalContainer?: HTMLElement | null;
	zIndex: number;
	tipClassName?: string;
	showArrow: boolean;
	hoverBridge: boolean;
	sideOffset: number;
	active: string | null;
	exitId: string | null;
	isExiting: boolean;
	isEntering: boolean;
	setIsEntering: (value: boolean) => void;
	activeAlign: TooltipResolvedAlign;
	morph: Morph;
	followAxis: false | "x" | "y" | "both";
	liveEntry: Entry | undefined;
	refs: UseFloatingReturn["refs"];
	floatingStyles: CSSProperties;
	context: FloatingContext;
	isPositioned: boolean;
	resolvedPlacement: string;
	getFloatingProps: (props?: Record<string, unknown>) => Record<string, unknown>;
	arrowRef: RefObject<SVGSVGElement | null>;
	motion: TooltipMotionBundle;
	finishExit: () => void;
	cancelHide: () => void;
	scheduleHide: () => void;
	handleTipBlurCapture: (event: FocusEvent<HTMLElement>) => void;
	isExitingRef: RefObject<boolean>;
};

/**
 * Measure strip + single morphing tip portal. Owned by TooltipProvider.
 */
export default function TooltipFloating(props: TooltipFloatingProps): ReactNode {
	// Props
	const {
		entries,
		setLabelEl,
		portalContainer,
		zIndex,
		tipClassName,
		showArrow,
		hoverBridge,
		sideOffset,
		active,
		exitId,
		isExiting,
		isEntering,
		setIsEntering,
		activeAlign,
		morph,
		followAxis,
		liveEntry,
		refs,
		floatingStyles,
		context,
		isPositioned,
		resolvedPlacement,
		getFloatingProps,
		arrowRef,
		motion,
		finishExit,
		cancelHide,
		scheduleHide,
		handleTipBlurCapture,
		isExitingRef,
	} = props;

	// Constants
	const state = resolveTooltipFloatingState({
		entries,
		liveEntry,
		active,
		exitId,
		isExiting,
		isEntering,
		isPositioned,
		morph,
		resolvedPlacement,
		hoverBridge,
		showArrow,
		followAxis,
		sideOffset,
		motion,
	});
	const { resolvedSide, present, activeEntry, tipHoverable, arrowVisible, reveal, bridgeStyle, hidden, tone } = state;
	const floatingProps = getFloatingProps(tooltipHandlers(state, cancelHide, scheduleHide, handleTipBlurCapture));

	return (
		<FloatingPortal root={portalContainer ?? undefined}>
			{/*
			  Measure strip — items-start + self-start so each cell keeps its own height.
			  Tip box uses measured width/height of the active cell only (no in-flow sizer).
			*/}
			<TooltipMeasureStrip entries={entries} setLabelEl={setLabelEl} />

			{/*
			  Single motion node owns appear + exit. Exit stays mounted (isExiting) so a sibling
			  hop can cancel mid-flight without unmount flash; finishExit clears morph after.
			*/}
			<AnimatePresence>
				{present && (
					<m.div
						key="tooltip"
						initial={hidden}
						{...floatingProps}
						ref={refs.setFloating}
						{...tooltipSurfaceAttributes(state, activeAlign, followAxis, isExiting, isPositioned)}
						data-slot="tooltip-overlay"
						exit={{ ...hidden, transition: { duration: 0 } }}
						animate={state.animate}
						transition={state.transition}
						className={cn("relative", tipHoverable ? "pointer-events-auto" : "pointer-events-none")}
						style={{ ...floatingStyles, width: morph.width, zIndex, transformOrigin: originFor(resolvedSide, activeAlign) }}
						onAnimationComplete={() => {
							// Parked at hidden until Floating UI positions — don't end enter there or
							// the reveal hop uses `{ duration: 0 }` and presets never play.
							if (isEntering && reveal && !isExitingRef.current) setIsEntering(false);
							if (isExitingRef.current) finishExit();
						}}
					>
						{bridgeStyle !== null && <div aria-hidden data-slot="tooltip-hover-bridge" className="absolute" style={bridgeStyle} />}
						<TooltipTipContent
							entries={entries}
							morph={morph}
							place={`${floatingStyles.left} ${floatingStyles.top}`}
							stripTransition={state.stripTransition}
							className={cn(tipClassName, tone.tip, activeEntry?.tipClassName)}
						/>

						{arrowVisible && (
							<FloatingArrow
								width={10}
								height={5}
								tipRadius={1}
								ref={arrowRef}
								context={context}
								className={cn("fill-foreground", tone.arrow, activeEntry?.arrowClassName)}
							/>
						)}
					</m.div>
				)}
			</AnimatePresence>
		</FloatingPortal>
	);
}
