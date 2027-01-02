import { panelId, tabId, TABS_TAP, triggerSizeClass, useTabs, type TabsVariant } from "./utils.ts";
import { useLayoutEffect, type MouseEvent, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";

const triggerRadius: Record<TabsVariant, string> = { segment: "rounded-md", pill: "rounded-full", underline: "" };

export type TabsTriggerProps = {
	onClose?: (value: string) => void;
	indicatorClassName?: string;
	/** Label, icons, badges — compose freely; no `icon` / `badge` props. */
	children: ReactNode;
	className?: string;
	disabled?: boolean;
	/** Show a close control. Wire `onClose` (or root `onClose`) to remove the tab. */
	closable?: boolean;
	value: string;
	/** Accessible name for the close control. @default `"Close {value}"` */
	closeLabel?: string;
};

function rootClassName(variant: TabsVariant, showClose: boolean): string {
	return cn("relative z-10 inline-flex shrink-0 items-center", showClose ? "gap-0.5" : null, triggerRadius[variant]);
}

function triggerClassName(variant: TabsVariant, active: boolean, showClose: boolean, activeColor: string, sizeClass: string, className?: string): string {
	return cn(
		"inline-flex cursor-pointer items-center justify-center gap-1.5 bg-transparent font-medium whitespace-nowrap outline-none",
		"focus-visible:ring-2 focus-visible:ring-ring",
		// The list of underlined tabs has no padding and cuts what is outside it when it scrolls, so their ring is inside.
		variant === "underline" ? "[--enten-focus-offset:-3px] focus-visible:ring-inset" : "focus-visible:ring-offset-2 focus-visible:ring-offset-background",
		"aria-disabled:cursor-not-allowed aria-disabled:opacity-40",
		sizeClass,
		showClose ? "pe-1" : null,
		active ? activeColor : "text-muted-foreground hover:text-foreground aria-disabled:hover:text-muted-foreground",
		triggerRadius[variant],
		className,
	);
}

function closeClassName(underline: boolean, active: boolean): string {
	return cn(
		"inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm opacity-70 outline-none",
		"hover:bg-foreground/10 hover:opacity-100",
		"focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring",
		"disabled:pointer-events-none disabled:opacity-40",
		underline ? "me-1 mb-1.5" : "me-1",
		active && !underline ? "text-primary-foreground" : "text-muted-foreground",
	);
}

export default function TabsTrigger(props: TabsTriggerProps): ReactNode {
	// Props
	const { value, children, className, indicatorClassName, disabled = false, closable = false, onClose, closeLabel } = props;

	// Hooks
	const {
		setIndicatorClassName,
		onClose: onCloseRoot,
		armCloseFocus,
		setFocusedValue,
		value: current,
		focusedValue,
		orientation,
		activation,
		setValue,
		variant,
		animate,
		baseId,
		reduce,
		size,
	} = useTabs();

	// Constants
	const active = current === value;
	const underline = variant === "underline";
	const motionOn = animate && !reduce && !disabled;
	const tabbable = activation === "manual" ? focusedValue === value : active;

	const closeHandler = onClose ?? onCloseRoot;
	const showClose = closable && closeHandler !== undefined;
	const activeColor = underline ? "text-foreground" : "text-primary-foreground";

	// Effects
	useLayoutEffect(() => {
		if (active) setIndicatorClassName(indicatorClassName);
	}, [active, indicatorClassName, setIndicatorClassName]);

	// Functions
	function handleClose(event: MouseEvent<HTMLButtonElement>): void {
		event.preventDefault();
		event.stopPropagation();
		armCloseFocus(value);
		closeHandler?.(value);
	}

	return (
		<div data-tabs-trigger-root className={rootClassName(variant, showClose)}>
			<m.button
				role="tab"
				type="button"
				data-tab-value={value}
				aria-selected={active}
				id={tabId(baseId, value)}
				tabIndex={tabbable ? 0 : -1}
				aria-controls={panelId(baseId, value)}
				onFocus={() => setFocusedValue(value)}
				aria-disabled={disabled ? true : undefined}
				onClick={() => {
					if (!disabled) setValue(value);
				}}
				whileTap={motionOn ? TABS_TAP : undefined}
				className={triggerClassName(variant, active, showClose, activeColor, triggerSizeClass(variant, size, orientation), className)}
			>
				{children}
			</m.button>
			{showClose ? (
				<button
					type="button"
					tabIndex={-1}
					data-tabs-close
					disabled={disabled}
					onClick={handleClose}
					aria-label={closeLabel ?? `Close ${value}`}
					className={closeClassName(underline, active)}
				>
					<XIcon className="size-3" weight="bold" aria-hidden />
				</button>
			) : null}
		</div>
	);
}
