import { createContext, isValidElement, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import TooltipProviderRoot from "@/components/ui/animated/overlay/tooltip/parts/TooltipProvider.tsx";
import TooltipTriggerRoot from "@/components/ui/animated/overlay/tooltip/parts/TooltipTrigger.tsx";
import { useOptionalTooltip } from "./parts/utils.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { TooltipAlign, TooltipFollowCursor, TooltipProviderProps, TooltipSide, TooltipTone } from "./parts/utils.ts";
import type { useRender as UseRender } from "@base-ui/react/use-render";

/**
 * Content-composition API over `Tooltip` — Provider / Tooltip / Trigger / Content
 * so call sites can use the familiar sibling-Content shape.
 */

const DEFAULT_TIP_CLASS = "bg-primary text-primary-foreground";
const DEFAULT_ARROW_CLASS = "fill-primary";

/** Maps to Tooltip `delay`. @default 0 */
type CompactTooltipProviderProps = Omit<TooltipProviderProps, "delay"> & { openDelay?: number };

type ContentChrome = {
	arrowClassName?: string;
	tipClassName?: string;
	hideArrow?: boolean;
	tone?: TooltipTone;
	icon?: ReactNode;
};

type LocalTooltipContextValue = {
	side: TooltipSide;
	shortcut?: string;
	sideOffset: number;
	align: TooltipAlign;
	interactive: boolean;
	chrome: ContentChrome;
	label: ReactNode | null;
	followCursor?: TooltipFollowCursor;
	setContent: (label: ReactNode, shortcut: string | undefined, chrome: ContentChrome) => void;
};

const LocalTooltipContext = createContext<LocalTooltipContextValue | null>(null);

function useLocalTooltip(): LocalTooltipContextValue {
	const ctx = useContext(LocalTooltipContext);
	if (!ctx) throw new Error("TooltipTrigger / TooltipContent must be used inside Tooltip");
	return ctx;
}

/**
 * Shared tip host. Prefer one provider per page/section.
 *
 * @example
 * ```tsx
 * <TooltipProvider openDelay={200}>
 *   <Tooltip>
 *     <TooltipTrigger><Button>Save</Button></TooltipTrigger>
 *     <TooltipContent shortcut="Ctrl+S">Save draft</TooltipContent>
 *   </Tooltip>
 * </TooltipProvider>
 * ```
 */
export function TooltipProvider({ openDelay = 0, children, ...rest }: CompactTooltipProviderProps): ReactNode {
	return (
		<TooltipProviderRoot delay={openDelay} {...rest}>
			{children}
		</TooltipProviderRoot>
	);
}

export type TooltipProps = {
	side?: TooltipSide;
	sideOffset?: number;
	children: ReactNode;
	align?: TooltipAlign;
	/** Allow buttons/links inside `TooltipContent`. */
	interactive?: boolean;
	/** Track the pointer while open. */
	followCursor?: TooltipFollowCursor;
};

/**
 * Pairs a trigger with content and carries per-tip placement into the shared provider.
 *
 * @example
 * ```tsx
 * <Tooltip side="top">
 *   <TooltipTrigger render={<Button type="button">Save</Button>} />
 *   <TooltipContent shortcut="⌘S">Save draft</TooltipContent>
 * </Tooltip>
 * ```
 */
export function Tooltip(props: TooltipProps): ReactNode {
	// Props
	const { children, side = "top", align = "auto", sideOffset = 10, interactive = false, followCursor } = props;

	// State
	const [chrome, setChrome] = useState<ContentChrome>({});
	const [label, setLabel] = useState<ReactNode | null>(null);
	const [shortcut, setShortcut] = useState<string | undefined>(undefined);

	// Memoized Functions
	const setContent = useCallback((nextLabel: ReactNode, nextShortcut: string | undefined, nextChrome: ContentChrome): void => {
		setLabel(nextLabel);
		setShortcut(nextShortcut);
		setChrome(nextChrome);
	}, []);

	// Memoized Constants
	const value = useMemo<LocalTooltipContextValue>(
		() => ({ side, align, sideOffset, interactive, followCursor, label, shortcut, chrome, setContent }),
		[align, chrome, followCursor, interactive, label, setContent, shortcut, side, sideOffset],
	);

	return <LocalTooltipContext.Provider value={value}>{children}</LocalTooltipContext.Provider>;
}

type TooltipContentProps = {
	children: ReactNode;
	/** Optional keyboard shortcut rendered beside the label. */
	shortcut?: string;
	/** Optional leading icon inside the tip (decorative). */
	icon?: ReactNode;
	/** Semantic tip surface / arrow chrome. */
	tone?: TooltipTone;
	/** Tip surface classes — merged onto the default primary chrome. */
	className?: string;
	/** Arrow fill classes. Defaults to `fill-primary` when using the default chrome. */
	arrowClassName?: string;
	/** Skip the arrow for this tip. */
	hideArrow?: boolean;
};

/**
 * Declares tip copy + chrome for the sibling trigger. Renders nothing in-place — the
 * provider draws the shared bubble.
 *
 * @example
 * ```tsx
 * <TooltipContent tone="danger" icon={<TrashIcon />}>
 *   Delete forever
 * </TooltipContent>
 * ```
 */
export function TooltipContent(props: TooltipContentProps): ReactNode {
	// Props
	const { children, shortcut, icon, tone, className, arrowClassName, hideArrow = false } = props;

	// Hooks
	const { setContent } = useLocalTooltip();

	// Effects
	useLayoutEffect(() => {
		const usingTone = tone !== undefined && tone !== "default";
		setContent(children, shortcut, {
			tipClassName: usingTone ? className : cn(DEFAULT_TIP_CLASS, className),
			arrowClassName: arrowClassName ?? (usingTone ? undefined : DEFAULT_ARROW_CLASS),
			hideArrow,
			icon,
			tone,
		});
	}, [arrowClassName, children, className, hideArrow, icon, setContent, shortcut, tone]);

	return null;
}

type ContentTooltipTriggerProps = {
	/**
	 * Compose onto a custom element (Base UI `render`).
	 * Disabled / `aria-disabled` elements are wrapped automatically so hover/focus still work.
	 *
	 * @example
	 * ```tsx
	 * <TooltipTrigger render={<Button type="button">Save</Button>} />
	 * ```
	 */
	render?: UseRender.RenderProp;
	"aria-label"?: string;
	children?: ReactNode;
	className?: string;

	/** When true, interaction will not open this tip. */
	disabled?: boolean;

	/** Stable id for controlled `open` / imperative `show(id)`. */
	id?: string;
};

/**
 * Hover/focus target. Reads label + chrome from the sibling `TooltipContent` via local context.
 *
 * @example
 * ```tsx
 * <TooltipTrigger render={<Button type="button">Save</Button>} />
 * ```
 */
export function TooltipTrigger({ children, id, disabled, render, className, "aria-label": ariaLabel }: ContentTooltipTriggerProps): ReactNode {
	// Hooks
	const { label, shortcut, side, align, sideOffset, interactive, followCursor, chrome } = useLocalTooltip();

	// Fallback before Content registers — bare spans can't take aria-label; the real trigger applies it.
	return label === null ? (
		isValidElement(render) ? (
			render
		) : (
			<span className={className}>{children}</span>
		)
	) : (
		<TooltipTriggerRoot
			id={id}
			side={side}
			label={label}
			align={align}
			render={render}
			icon={chrome.icon}
			tone={chrome.tone}
			shortcut={shortcut}
			disabled={disabled}
			className={className}
			aria-label={ariaLabel}
			sideOffset={sideOffset}
			interactive={interactive}
			followCursor={followCursor}
			hideArrow={chrome.hideArrow}
			tipClassName={chrome.tipClassName}
			arrowClassName={chrome.arrowClassName}
		>
			{render ? undefined : children}
		</TooltipTriggerRoot>
	);
}

/** Truthy under a Tooltip provider — Avatar uses this to avoid nesting. */
export function useOptionalGlobalTooltip(): true | undefined {
	return useOptionalTooltip() ? true : undefined;
}
