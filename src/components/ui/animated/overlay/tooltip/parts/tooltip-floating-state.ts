import { appearOffset, hoverBridgeStyle, toneChrome } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";

import type { Entry, Morph, TooltipSide, TooltipMotionBundle, TooltipResolvedAlign } from "@/components/ui/animated/overlay/tooltip/parts/utils.ts";
import type { CSSProperties, FocusEvent } from "react";
import type { Transition } from "motion/react";

type FollowAxis = false | "x" | "y" | "both";
type TipVisual = { opacity: number; scale: number; x: number; y: number };

const SHOWN: TipVisual = { opacity: 1, scale: 1, x: 0, y: 0 };
const INSTANT: Transition = { duration: 0 };

export type TooltipFloatingStateInput = {
	entries: Array<Entry>;
	liveEntry: Entry | undefined;
	active: string | null;
	exitId: string | null;
	isExiting: boolean;
	isEntering: boolean;
	isPositioned: boolean;
	morph: Morph;
	resolvedPlacement: string;
	hoverBridge: boolean;
	showArrow: boolean;
	followAxis: FollowAxis;
	sideOffset: number;
	motion: TooltipMotionBundle;
};

export type TooltipFloatingState = {
	resolvedSide: TooltipSide;
	paintId: string | null;
	present: boolean;
	activeEntry: Entry | undefined;
	activeInteractive: boolean;
	tipHoverable: boolean;
	arrowVisible: boolean;
	reveal: boolean;
	bridgeStyle: CSSProperties | null;
	hidden: TipVisual;
	animate: TipVisual;
	transition: Transition;
	stripTransition: Transition;
	tone: { tip?: string; arrow?: string };
};

type TipSurfaceAttributes = {
	id: string | undefined;
	role: "dialog" | "tooltip";
	"aria-modal": false | undefined;
	"aria-label": string | undefined;
	"data-side": TooltipSide;
	"data-align": TooltipResolvedAlign;
	"data-tone": string;
	"data-interactive": "" | undefined;
	"data-follow-cursor": "x" | "y" | "both" | undefined;
	"data-state": "open" | "closed";
};

type TipHandlers = {
	onMouseEnter: (() => void) | undefined;
	onMouseLeave: (() => void) | undefined;
	onFocusCapture: (() => void) | undefined;
	onBlurCapture: ((event: FocusEvent<HTMLElement>) => void) | undefined;
};

/** Which entry paints (live vs the one still exiting), and how the single morphing tip should be shown. */
export function resolveTooltipFloatingState(input: TooltipFloatingStateInput): TooltipFloatingState {
	const { entries, liveEntry, active, exitId, isExiting, isEntering, isPositioned, morph, hoverBridge, followAxis, motion } = input;
	const resolvedSide = (input.resolvedPlacement.split("-")[0] ?? "top") as TooltipSide;
	const paintId = active ?? exitId;
	const present = (active !== null || isExiting) && morph.width > 0 && morph.height > 0;
	const activeEntry = paintId === active ? liveEntry : paintId !== null ? entries.find((entry) => entry.id === paintId) : undefined;
	const activeInteractive = activeEntry?.interactive === true;
	const offset = appearOffset(resolvedSide, motion.travelPx);
	const hidden: TipVisual = { opacity: 0, scale: motion.scaleFrom, x: offset.x, y: offset.y };
	const reveal = isPositioned || (!isEntering && present && !isExiting);
	const bridgeGap = activeEntry?.sideOffset ?? input.sideOffset;

	return {
		resolvedSide,
		paintId,
		present,
		activeEntry,
		activeInteractive,
		tipHoverable: !isExiting && (hoverBridge || activeInteractive || followAxis !== false),
		arrowVisible: input.showArrow && activeEntry?.hideArrow !== true && followAxis === false,
		reveal,
		bridgeStyle: hoverBridge && followAxis === false ? hoverBridgeStyle(resolvedSide, bridgeGap) : null,
		hidden,
		animate: isExiting || !reveal ? hidden : SHOWN,
		transition: isExiting ? motion.exit : isEntering ? motion.appear : INSTANT,
		stripTransition: isEntering ? INSTANT : motion.strip,
		tone: toneChrome(activeEntry?.tone),
	};
}

export function tooltipSurfaceAttributes(
	state: TooltipFloatingState,
	activeAlign: TooltipResolvedAlign,
	followAxis: FollowAxis,
	isExiting: boolean,
	isPositioned: boolean,
): TipSurfaceAttributes {
	const { activeEntry, activeInteractive } = state;
	return {
		id: state.paintId ?? undefined,
		role: activeInteractive ? "dialog" : "tooltip",
		"aria-modal": activeInteractive ? false : undefined,
		"aria-label": activeInteractive && typeof activeEntry?.label === "string" ? activeEntry.label : undefined,
		"data-side": state.resolvedSide,
		"data-align": activeAlign,
		"data-tone": activeEntry?.tone ?? "default",
		"data-interactive": activeInteractive ? "" : undefined,
		"data-follow-cursor": followAxis === false ? undefined : followAxis,
		"data-state": !isExiting && isPositioned ? "open" : "closed",
	};
}

export function tooltipHandlers(
	state: TooltipFloatingState,
	cancelHide: () => void,
	scheduleHide: () => void,
	handleTipBlurCapture: (event: FocusEvent<HTMLElement>) => void,
): TipHandlers {
	const { tipHoverable, activeInteractive } = state;
	return {
		onMouseEnter: tipHoverable ? cancelHide : undefined,
		onMouseLeave: tipHoverable ? scheduleHide : undefined,
		onFocusCapture: activeInteractive ? cancelHide : undefined,
		onBlurCapture: activeInteractive ? handleTipBlurCapture : undefined,
	};
}
