import { SPRING_LAYOUT, SPRING_SNAPPY } from "@/components/ui/animated/shared/motion-presets.ts";
import getStrictContext from "@/utils/functions/GetStrictContext.tsx";

import type { ReactNode, RefObject } from "react";
import type { Transition } from "motion/react";

// Types
export type IndicatorBox = { x: number; y: number; width: number; height: number };
export type TabsVariant = "pill" | "underline" | "segment";
export type TabsSize = "sm" | "md";
export type TabsOrientation = "horizontal" | "vertical";
export type TabsActivation = "automatic" | "manual";

export type TabsListProps = {
	children: ReactNode;
	className?: string;
	/** Accessible name when no visible label. Prefer `aria-labelledby` when a heading exists. */
	"aria-label"?: string;
	"aria-labelledby"?: string;
	/**
	 * Clip the list and scroll the active tab into view on change.
	 * Horizontal → `overflow-x`; vertical → `overflow-y`.
	 * @default `false`
	 */
	overflow?: boolean;
};

export interface ITabsContextValue {
	setIndicatorClassName: (className: string | undefined) => void;
	setFocusedValue: (value: string) => void;
	/** Remember the neighbor tab so focus can move there after `onClose` unmounts this one. */
	armCloseFocus: (value: string) => void;
	listRef: RefObject<HTMLDivElement | null>;
	indicatorClassName: string | undefined;
	setValue: (value: string) => void;
	orientation: TabsOrientation;
	activation: TabsActivation;
	focusedValue: string;
	variant: TabsVariant;
	direction: 1 | -1;
	animate: boolean;
	reduce: boolean;
	/** When true, panels stay unmounted until first selected (and unmount again when inactive). */
	lazy: boolean;
	onClose?: (value: string) => void;
	baseId: string;
	value: string;
	size: TabsSize;
}

// Functions

export function indicatorRadius(variant: TabsVariant): string | undefined {
	switch (variant) {
		case "pill":
			return "rounded-full";
		case "segment":
			return "rounded-md";
		default:
			return undefined;
	}
}

export function isTabDisabled(tab: HTMLElement): boolean {
	return tab.getAttribute("aria-disabled") === "true";
}

/** How thick the line of `underline` is. */
const LINE = 3;

/** Scrollport-relative box — pairs with a clipped indicator layer so springs can't inflate scrollWidth. */
export function readIndicatorBox(list: HTMLElement, active: HTMLElement, variant: TabsVariant, orientation: TabsOrientation): IndicatorBox {
	const listBox = list.getBoundingClientRect();
	const activeBox = active.getBoundingClientRect();
	const x = activeBox.left - listBox.left;
	const y = activeBox.top - listBox.top;
	const width = activeBox.width;
	const height = activeBox.height;

	if (variant !== "underline") return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };

	// `clientWidth` and `clientHeight` are rounded, and a line half a pixel too far is cut off or not drawn at all.
	const innerWidth = Math.floor(listBox.width - (list.offsetWidth - list.clientWidth));
	const innerHeight = Math.floor(listBox.height - (list.offsetHeight - list.clientHeight));

	return orientation === "vertical"
		? { x: innerWidth - LINE, y: Math.round(y), width: LINE, height: Math.round(height) }
		: { x: Math.round(x), y: innerHeight - LINE, width: Math.round(width), height: LINE };
}

/** Scroll only the list — `scrollIntoView` walks ancestors and can flash a page scrollbar. */
export function scrollTabIntoList(list: HTMLElement, tab: HTMLElement, orientation: TabsOrientation, smooth: boolean): void {
	const listBox = list.getBoundingClientRect();
	const tabBox = tab.getBoundingClientRect();
	const behavior: ScrollBehavior = smooth ? "smooth" : "auto";

	if (orientation === "vertical") {
		if (tabBox.top < listBox.top) list.scrollBy({ top: tabBox.top - listBox.top, behavior });
		else if (tabBox.bottom > listBox.bottom) list.scrollBy({ top: tabBox.bottom - listBox.bottom, behavior });
		return;
	}

	if (tabBox.left < listBox.left) list.scrollBy({ left: tabBox.left - listBox.left, behavior });
	else if (tabBox.right > listBox.right) list.scrollBy({ left: tabBox.right - listBox.right, behavior });
}

export function tabId(baseId: string, value: string): string {
	return `${baseId}-tab-${value}`;
}

export function panelId(baseId: string, value: string): string {
	return `${baseId}-panel-${value}`;
}

export function triggerSizeClass(variant: TabsVariant, size: TabsSize, orientation: TabsOrientation): string {
	const verticalUnderline = orientation === "vertical" && variant === "underline";

	if (size === "sm") {
		if (verticalUnderline) return "isolate -me-px min-h-9 w-full justify-start px-2.5 py-1.5 text-[13px]";
		return variant === "underline" ? "isolate -mb-px min-h-9 px-2.5 pt-0.5 pb-2 text-[13px]" : "px-2.5 py-1 text-[13px]";
	}

	if (verticalUnderline) return "isolate -me-px min-h-11 w-full justify-start px-3 py-2 text-sm";
	return variant === "underline" ? "isolate -mb-px min-h-11 px-3 pt-1 pb-2.5 text-sm" : "px-3.5 py-1.5 text-sm";
}

export function listOrientationClass(variant: TabsVariant, orientation: TabsOrientation): string {
	if (orientation === "vertical") {
		switch (variant) {
			case "underline":
				return "relative inline-flex flex-col items-stretch gap-1 border-e border-border";
			case "segment":
				return "relative inline-flex flex-col items-stretch gap-0 rounded-lg bg-card p-0.5";
			default:
				return "relative inline-flex flex-col items-stretch gap-1 rounded-full bg-card p-1";
		}
	}

	switch (variant) {
		case "underline":
			return "relative inline-flex items-center gap-1 border-b border-border";
		case "segment":
			return "relative inline-flex items-center gap-0 rounded-lg bg-card p-0.5";
		default:
			return "relative inline-flex items-center gap-1 rounded-full bg-card p-1";
	}
}

// Context
export const [TabsProvider, useTabs] = getStrictContext<ITabsContextValue>("Tabs");

// Motion

/**
 * Indicator glide — house springs; `width` uses the softer layout spring so long
 * jumps stretch mid-flight, then settle.
 */
export const TABS_INDICATOR_TRANSITION = {
	height: SPRING_SNAPPY,
	width: SPRING_LAYOUT,
	x: SPRING_SNAPPY,
	y: SPRING_SNAPPY,
} as const satisfies Transition;

/** Panel enter — directional slide settles with the indicator. */
export const TABS_PANEL_TRANSITION = SPRING_SNAPPY;

/** Press feedback on triggers. */
export const TABS_TAP = { scale: 0.97 } as const;

export const TABS_PANEL_TRAVEL_PX = 10;
