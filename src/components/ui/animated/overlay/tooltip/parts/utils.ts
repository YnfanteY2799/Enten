import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import {
	MOTION_EASE_SMOOTH,
	MOTION_EASE_EXIT,
	SPRING_BOUNCE,
	SPRING_SNAPPY,
	MOTION_SCALE,
	SPRING_MORPH,
	SPRING_SOFT,
	SPRING_POP,
} from "@/components/ui/animated/shared/motion-presets.ts";

import type { useRender as UseRender } from "@base-ui/react/use-render";
import type { Placement } from "@floating-ui/react";
import type { Transition } from "motion/react";

export type TooltipAlign = "start" | "center" | "end" | "auto";
export type TooltipResolvedAlign = Exclude<TooltipAlign, "auto">;
export type TooltipSide = "top" | "bottom" | "left" | "right";
export type TooltipFollowCursor = boolean | "x" | "y" | "both";
export type TooltipTone = "default" | "success" | "danger" | "warning" | "info";
export type Morph = { x: number; width: number; height: number };

export type Entry = {
	id: string;
	label: ReactNode;
	icon?: ReactNode;
	shortcut?: string;
	hideArrow?: boolean;

	tone?: TooltipTone;
	side?: TooltipSide;

	sideOffset?: number;
	align?: TooltipAlign;

	/** Tip surface classes while this entry is active (bg / text / radius). */
	tipClassName?: string;

	/** Allow pointer/focus inside the tip (buttons, links). */
	interactive?: boolean;

	/** Arrow fill classes while this entry is active. */
	arrowClassName?: string;

	/** Anchor the tip to the pointer while open. */
	followCursor?: TooltipFollowCursor;
};

export const TOOLTIP_MOTION_PRESETS = ["soft", "pop", "snappy", "fade", "bounce", "none"] as const;

export type TooltipMotionPreset = (typeof TOOLTIP_MOTION_PRESETS)[number];

export const DEFAULT_TOOLTIP_PRESET: TooltipMotionPreset = "soft";

export type TooltipMotionBundle = {
	appear: Transition;

	/** Label-strip hop when moving between tips. */
	strip: Transition;

	/** Closed scale floor — never animate from 0. */
	scaleFrom: number;

	/** Appear travel toward the trigger (px). */
	travelPx: number;

	exit: Transition;
};

export type TooltipProviderProps = {
	children: ReactNode;

	/** Hover delay before the first tip appears (ms). @default 300 */
	delay?: number;

	/** Delay before hide when leaving a trigger — lets you hop to another. @default 80 */
	closeDelay?: number;

	/**
	 * After a tip closes, stay “warm” this long (ms) so the next open skips `delay`.
	 * Set `0` to always wait. @default 300
	 */
	skipDelay?: number;

	/** Preferred side of the trigger. Flips when there isn’t room. @default "top" */
	side?: TooltipSide;

	/**
	 * Alignment along that side. `"auto"` (default) picks start / center / end from the
	 * trigger’s room in the viewport so the tip grows toward open space.
	 * @default "auto"
	 */
	align?: TooltipAlign;

	/** Gap between trigger and tip (px). @default 8 */
	sideOffset?: number;

	/** Draw a Floating UI arrow. @default true */
	showArrow?: boolean;

	/** Classes for the tip bubble surface. */
	tipClassName?: string;

	/** Appear / exit / hop motion. @default "soft" */
	preset?: TooltipMotionPreset;

	/**
	 * Keep the tip open while the pointer moves from trigger → tip (and while over the tip).
	 * @default true
	 */
	hoverBridge?: boolean;

	/**
	 * Portal mount node. Defaults to `document.body`.
	 * Pass a drawer/dialog scoped element when the tip must stack inside that overlay.
	 */
	portalContainer?: HTMLElement | null;

	/**
	 * Stacking order for the tip layer. Raise above nested drawers/dialogs when needed.
	 * @default 50
	 */
	zIndex?: number;

	/**
	 * Default cursor tracking for tips under this provider. Per-trigger `followCursor` wins.
	 * @default false
	 */
	followCursor?: TooltipFollowCursor;

	/**
	 * Controlled active trigger id (`null` = closed). Pair with `onOpenChange`.
	 * Trigger `id`s must be stable author-provided strings when controlling.
	 */
	open?: string | null;

	/** Uncontrolled initial open trigger id. Ignored when `open` is set. */
	defaultOpen?: string | null;

	/** Fires with the active trigger id, or `null` when the tip closes. */
	onOpenChange?: (openId: string | null) => void;
};

export type TooltipContextValue = {
	setTriggerEl: (id: string, el: HTMLElement | null) => void;
	setLabelEl: (id: string, el: HTMLElement | null) => void;
	register: (entry: Entry) => void;
	unregister: (id: string) => void;
	show: (id: string) => void;
	scheduleHide: () => void;
	cancelHide: () => void;

	/** Currently open tip id — drives aria-describedby + touch toggle. */
	activeId: string | null;

	reduceMotion: boolean;
	hide: () => void;
	delay: number;
};

export type TooltipTriggerProps = {
	children?: ReactNode;
	/**
	 * Stable id for controlled `open` / imperative `show(id)`.
	 * Falls back to React’s `useId()` when omitted.
	 */
	id?: string;
	/** Tip copy for this trigger. */
	label: ReactNode;
	/** Optional shortcut shown beside the label. */
	shortcut?: string;
	/** Optional leading icon inside the tip (decorative). */
	icon?: ReactNode;
	/** Semantic tip surface / arrow chrome. Overridden by `tipClassName` / `arrowClassName`. */
	tone?: TooltipTone;
	/** Per-trigger placement override (used by the Tooltip compat API). */
	side?: TooltipSide;
	align?: TooltipAlign;
	sideOffset?: number;
	/** Tip surface classes while this trigger’s tip is active. */
	tipClassName?: string;
	/** Arrow fill classes while this trigger’s tip is active. */
	arrowClassName?: string;
	/** Hide the arrow for this tip only. */
	hideArrow?: boolean;
	/**
	 * Tip may contain buttons/links. Uses `role="dialog"`, keeps open while focused inside,
	 * and enables pointer events on the bubble. Prefer a popover for heavy UI.
	 */
	interactive?: boolean;
	/** Track the pointer while this tip is open (`true` = both axes). */
	followCursor?: TooltipFollowCursor;
	/**
	 * When true, interaction will not open this tip (Base UI). Controlled / imperative
	 * `show` can still open it unless you guard that yourself.
	 */
	disabled?: boolean;
	/**
	 * Compose onto a custom element (Base UI `render`).
	 * Disabled / `aria-disabled` elements are wrapped automatically so hover/focus still work.
	 *
	 * @example
	 * ```tsx
	 * <Tooltip.Trigger label="Save" render={<Button type="button">Save</Button>} />
	 * ```
	 */
	render?: UseRender.RenderProp;
	className?: string;
	tabIndex?: number;
	"aria-label"?: string;
	"aria-describedby"?: string;
};

const INSTANT: Transition = { duration: 0 };

const EXIT_SOFT: Transition = {
	opacity: { duration: 0.12, ease: MOTION_EASE_EXIT },
	scale: { duration: 0.14, ease: MOTION_EASE_EXIT },
	x: { duration: 0.14, ease: MOTION_EASE_EXIT },
	y: { duration: 0.14, ease: MOTION_EASE_EXIT },
};

const EXIT_SNAPPY: Transition = {
	opacity: { duration: 0.08, ease: MOTION_EASE_EXIT },
	scale: { duration: 0.1, ease: MOTION_EASE_EXIT },
	x: { duration: 0.1, ease: MOTION_EASE_EXIT },
	y: { duration: 0.1, ease: MOTION_EASE_EXIT },
};

const TOOLTIP_MOTION: Record<TooltipMotionPreset, TooltipMotionBundle> = {
	soft: {
		appear: { opacity: { duration: 0.18, ease: MOTION_EASE_SMOOTH }, scale: SPRING_SOFT, x: SPRING_SOFT, y: SPRING_SOFT },
		scaleFrom: MOTION_SCALE.menu,
		strip: SPRING_MORPH,
		exit: EXIT_SOFT,
		travelPx: 6,
	},
	pop: {
		appear: { opacity: { duration: 0.14, ease: MOTION_EASE_SMOOTH }, scale: SPRING_POP, x: SPRING_POP, y: SPRING_POP },
		scaleFrom: MOTION_SCALE.spring,
		strip: SPRING_POP,
		exit: EXIT_SOFT,
		travelPx: 8,
	},
	snappy: {
		appear: { opacity: { duration: 0.1, ease: MOTION_EASE_SMOOTH }, scale: SPRING_SNAPPY, x: SPRING_SNAPPY, y: SPRING_SNAPPY },
		scaleFrom: MOTION_SCALE.modal,
		strip: SPRING_SNAPPY,
		exit: EXIT_SNAPPY,
		travelPx: 3,
	},
	fade: {
		appear: { opacity: { duration: 0.16, ease: MOTION_EASE_SMOOTH } },
		exit: { opacity: { duration: 0.1, ease: MOTION_EASE_EXIT } },
		strip: SPRING_MORPH,
		scaleFrom: 1,
		travelPx: 0,
	},
	bounce: {
		appear: { opacity: { duration: 0.16, ease: MOTION_EASE_SMOOTH }, scale: SPRING_BOUNCE, x: SPRING_BOUNCE, y: SPRING_BOUNCE },
		scaleFrom: MOTION_SCALE.bounce,
		strip: SPRING_BOUNCE,
		exit: EXIT_SOFT,
		travelPx: 10,
	},
	none: { scaleFrom: 1, travelPx: 0, appear: INSTANT, exit: INSTANT, strip: INSTANT },
};

const REDUCED: TooltipMotionBundle = {
	appear: { opacity: { duration: 0.12, ease: MOTION_EASE_SMOOTH } },
	exit: { opacity: { duration: 0.09, ease: MOTION_EASE_EXIT } },
	strip: INSTANT,
	scaleFrom: 1,
	travelPx: 0,
};

const TONE_SURFACE: Record<Exclude<TooltipTone, "default">, { tip: string; arrow: string }> = {
	success: { tip: "bg-success text-success-foreground", arrow: "fill-success" },
	warning: { tip: "bg-warning text-warning-foreground", arrow: "fill-warning" },
	danger: { tip: "bg-destructive text-white", arrow: "fill-destructive" },
	info: { tip: "bg-info text-info-foreground", arrow: "fill-info" },
};

/**
 * Shared measure + paint cell — wrapping + padding must match or morph desyncs.
 * self-start: in a shared strip, stretch would make every cell as tall as the tallest tip.
 */
export const LABEL_CELL_CLASS = "inline-flex h-fit max-w-xs shrink-0 self-start items-center gap-1.5 px-2.5 py-1.5 text-xs";

// Functions

export function resolveTooltipMotion(preset: TooltipMotionPreset, reduceMotion: boolean): TooltipMotionBundle {
	return reduceMotion ? REDUCED : TOOLTIP_MOTION[preset];
}

/**
 * Resolve `"auto"` from the trigger’s leftover space on the cross axis —
 * tip grows toward the roomier side; near-equal stays centered.
 */
export function resolveAlign(align: TooltipAlign, side: TooltipSide, trigger: HTMLElement): TooltipResolvedAlign {
	if (align !== "auto") return align;
	const rect = trigger.getBoundingClientRect();
	const horizontal = side === "top" || side === "bottom";
	const startSpace = horizontal ? rect.left : rect.top;
	const endSpace = horizontal ? window.innerWidth - rect.right : window.innerHeight - rect.bottom;
	const bias = endSpace - startSpace;
	// ponytail: 48px band avoids flicker when the trigger sits near mid-viewport
	if (bias > 48) return "start";
	if (bias < -48) return "end";
	return "center";
}

/** Grow from the trigger edge so the tip feels attached. */
export function originFor(side: TooltipSide, align: TooltipResolvedAlign): string {
	const cross = align === "start" ? "0%" : align === "end" ? "100%" : "50%";
	switch (side) {
		case "top":
			return `${cross} 100%`;
		case "bottom":
			return `${cross} 0%`;
		case "left":
			return `100% ${cross}`;
		case "right":
			return `0% ${cross}`;
	}
}

/** Travel toward the trigger on appear / away on exit. */
export function appearOffset(side: TooltipSide, travelPx: number): { x: number; y: number } {
	if (travelPx <= 0) return { x: 0, y: 0 };
	switch (side) {
		case "top":
			return { x: 0, y: travelPx };
		case "bottom":
			return { x: 0, y: -travelPx };
		case "left":
			return { x: travelPx, y: 0 };
		case "right":
			return { x: -travelPx, y: 0 };
	}
}

export function toneChrome(tone: TooltipTone | undefined): { tip?: string; arrow?: string } {
	return tone === undefined || tone === "default" ? {} : TONE_SURFACE[tone];
}

export function toPlacement(side: TooltipSide, align: TooltipResolvedAlign): Placement {
	return align === "center" ? side : `${side}-${align}`;
}

export function entryEquals(a: Entry, b: Entry): boolean {
	return (
		a.label === b.label &&
		a.shortcut === b.shortcut &&
		a.icon === b.icon &&
		a.tone === b.tone &&
		a.side === b.side &&
		a.align === b.align &&
		a.sideOffset === b.sideOffset &&
		a.tipClassName === b.tipClassName &&
		a.arrowClassName === b.arrowClassName &&
		a.hideArrow === b.hideArrow &&
		a.interactive === b.interactive &&
		a.followCursor === b.followCursor
	);
}

// Contexts

export const TooltipContext = createContext<TooltipContextValue | null>(null);

/**
 * Imperative show / hide for the nearest provider. Prefer controlled `open` when React state owns visibility.
 */
export function useTooltip(): TooltipContextValue {
	const ctx = useContext(TooltipContext);
	if (!ctx) throw new Error("useTooltip / Tooltip.Trigger must be used inside Tooltip.Provider or Tooltip.Root");
	return ctx;
}

export function useOptionalTooltip(): TooltipContextValue | null {
	return useContext(TooltipContext);
}

/**
 * Absolute hit strip toward the trigger so the pointer can cross `sideOffset` without dropping hover.
 * Must not live as padding on the floating box — FloatingArrow anchors to that box’s edge and would
 * sit `gap` away from the tip body.
 */
export function hoverBridgeStyle(side: TooltipSide, gap: number): CSSProperties | null {
	if (gap <= 0) return null;
	switch (side) {
		case "top":
			return { left: 0, right: 0, top: "100%", height: gap };
		case "bottom":
			return { left: 0, right: 0, bottom: "100%", height: gap };
		case "left":
			return { top: 0, bottom: 0, left: "100%", width: gap };
		case "right":
			return { top: 0, bottom: 0, right: "100%", width: gap };
		default: {
			const _exhaustive: never = side;
			return _exhaustive;
		}
	}
}

export function resolveFollowAxis(value: TooltipFollowCursor | undefined): false | "x" | "y" | "both" {
	return value === undefined || value === false ? false : value === true ? "both" : value;
}
