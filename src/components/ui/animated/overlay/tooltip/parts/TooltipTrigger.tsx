import { useCallback, useId, useRef, useLayoutEffect, useEffect, isValidElement } from "react";
import { useRender, type useRender as UseRender } from "@base-ui/react/use-render";
import { useTooltip, type TooltipTriggerProps } from "./utils.ts";
import useHoverCapable from "@/utils/hooks/useHoverCapable.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode, PointerEvent, FocusEvent, ReactElement } from "react";

function isInertRenderElement(render: UseRender.RenderProp | undefined): render is ReactElement {
	if (!isValidElement(render)) return false;
	const props = render.props as { disabled?: boolean; "aria-disabled"?: boolean | string };
	return props.disabled === true || props["aria-disabled"] === true || props["aria-disabled"] === "true";
}

/** Prefer composing onto a focusable/custom host so we don't nest a tabIndex=0 wrapper. */
function isComposableTrigger(node: ReactNode): node is ReactElement {
	if (!isValidElement(node)) return false;
	if (typeof node.type !== "string") return true;
	switch (node.type) {
		case "button":
		case "a":
		case "summary":
			return true;
		default: {
			const props = node.props as { tabIndex?: number; href?: string };
			return props.tabIndex !== undefined || typeof props.href === "string";
		}
	}
}

function describedBy(open: boolean, tooltipId: string, existing?: string): string | undefined {
	if (!open) return existing;
	return existing ? `${existing} ${tooltipId}` : tooltipId;
}

/**
 * Hover/focus target that registers tip copy with the nearest `Tooltip.Provider`.
 *
 * Prefer `render` (or a single focusable child) so we don't wrap buttons in a tabIndex=0 span.
 *
 * @example
 * ```tsx
 * <Tooltip.Trigger label="Save" shortcut="⌘S" render={<Button type="button">Save</Button>} />
 * ```
 */
export default function TooltipTrigger(props: TooltipTriggerProps): ReactNode {
	// Props
	const {
		children,
		id: idProp,
		label,
		shortcut,
		icon,
		tone,
		side,
		align,
		sideOffset,
		tipClassName,
		arrowClassName,
		hideArrow,
		interactive = false,
		followCursor,
		disabled = false,
		render,
		className,
		tabIndex,
		"aria-label": ariaLabel,
		"aria-describedby": ariaDescribedBy,
	} = props;

	// Refs
	const triggerRef = useRef<HTMLElement | null>(null);
	const suppressNextFocusRef = useRef<boolean>(false);

	// Hooks
	const reactId = useId();
	const id = idProp ?? reactId;
	const { activeId, register, unregister, setTriggerEl, show, hide, scheduleHide, cancelHide } = useTooltip();
	const canHover = useHoverCapable();

	// Constants
	const open = activeId === id;
	// Single focusable/custom child composes like `render` so we don't wrap buttons in a tabIndex=0 span.
	const candidateRender = render ?? (isComposableTrigger(children) ? children : undefined);
	const wrapInert = isInertRenderElement(candidateRender);
	const resolvedRender = wrapInert ? undefined : candidateRender;
	const composing = resolvedRender !== undefined;
	const resolvedChildren = wrapInert ? candidateRender : composing ? undefined : children;

	// Memoized Functions
	const dismissFromPointer = useCallback((): void => {
		suppressNextFocusRef.current = true;
		hide();
		Promise.resolve().then(() => {
			suppressNextFocusRef.current = false;
		});
	}, [hide]);

	const handlePointerDown = useCallback(
		(_e: PointerEvent<HTMLElement>): void => {
			if (disabled) return;
			if (open) dismissFromPointer();
			else if (!canHover) {
				cancelHide();
				show(id);
			}
		},
		[canHover, cancelHide, disabled, dismissFromPointer, id, open, show],
	);

	const handleFocusCapture = useCallback(
		(_e: FocusEvent<HTMLElement>): void => {
			if (disabled || suppressNextFocusRef.current) return;
			cancelHide();
			show(id);
		},
		[cancelHide, disabled, id, show],
	);

	const handleBlurCapture = useCallback(
		(e: FocusEvent<HTMLElement>): void => {
			if (disabled) return;
			const next = e.relatedTarget;
			if (next instanceof Node && triggerRef.current?.contains(next)) return;
			// Focus moved into the tip bubble (interactive content) — tip handlers own dismiss.
			if (interactive && next instanceof Element && next.closest('[data-slot="tooltip-overlay"]')) return;
			scheduleHide();
		},
		[disabled, interactive, scheduleHide],
	);

	const handleMouseEnter = useCallback((): void => {
		if (disabled || !canHover) return;
		cancelHide();
		show(id);
	}, [canHover, cancelHide, disabled, id, show]);

	const handleMouseLeave = useCallback((): void => {
		if (disabled || !canHover) return;
		scheduleHide();
	}, [canHover, disabled, scheduleHide]);

	const setTriggerNode = useCallback(
		(el: HTMLElement | null): void => {
			triggerRef.current = el;
			setTriggerEl(id, el);
		},
		[id, setTriggerEl],
	);

	// Effects
	// Metadata can change every render (inline tip JSX); do not unregister on those updates —
	// unregister used to drop the trigger DOM ref and permanently break show().
	useLayoutEffect(() => {
		register({ id, label, shortcut, icon, tone, side, align, sideOffset, tipClassName, arrowClassName, hideArrow, interactive, followCursor });
	}, [align, arrowClassName, followCursor, hideArrow, icon, id, interactive, label, register, shortcut, side, sideOffset, tipClassName, tone]);

	useLayoutEffect(() => {
		return () => unregister(id);
	}, [id, unregister]);

	useEffect(() => {
		if (disabled && open) hide();
	}, [disabled, hide, open]);

	return useRender({
		ref: setTriggerNode,
		render: resolvedRender,
		defaultTagName: "span",
		props: {
			onPointerDown: handlePointerDown,
			onMouseEnter: handleMouseEnter,
			onMouseLeave: handleMouseLeave,
			onFocusCapture: handleFocusCapture,
			onBlurCapture: handleBlurCapture,
			// Default span needs a tab stop; composed hosts (Button, etc.) already have one.
			"aria-label": ariaLabel,
			"data-slot": "tooltip-trigger",
			"data-state": open ? "open" : "closed",
			"data-disabled": disabled ? "" : undefined,
			"aria-expanded": interactive ? open : undefined,
			tabIndex: composing ? tabIndex : (tabIndex ?? 0),
			"aria-haspopup": interactive ? "dialog" : undefined,
			"aria-controls": interactive && open ? id : undefined,
			"aria-describedby": describedBy(open, id, ariaDescribedBy),
			className: cn(composing ? undefined : "inline-flex", className),
			...(composing ? undefined : { children: resolvedChildren }),
		},
	});
}
