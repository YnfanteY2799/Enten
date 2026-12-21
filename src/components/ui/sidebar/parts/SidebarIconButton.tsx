import { DOCK_BTN, ICON_BTN, ICON_HOVER, tapProp } from "../utils/chrome.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import MotionLink from "./MotionLink.tsx";

import type { MouseEvent, ReactNode } from "react";

/** `to` renders a router link (real href, active page), `onClick` a plain button. `onIntent` runs on hover / focus, before the click (to preload what it opens). */
type SidebarIconButtonProps = { label: string; shortcut?: string; active?: boolean; children: ReactNode } & (
	| { onClick: (event: MouseEvent<HTMLButtonElement>) => void; onIntent?: () => void; to?: never }
	| { to: string; onClick?: never; onIntent?: never }
);

/**
 * Small footer / header icon button with hover sheen, press scale and a tooltip.
 * The button has no visible text in either sidebar state, so the tooltip is always on.
 *
 * Trap: the hover skin is a `hover:` class (pointer-gated by the browser), not `whileHover`, so it follows palette changes.
 *
 * @example
 * ```tsx
 * <SidebarIconButton label="Settings" onClick={openSettings}>
 *   <GearSixIcon className="size-[18px]" />
 * </SidebarIconButton>
 * ```
 */
export default function SidebarIconButton({ label, shortcut, onClick, onIntent, to, active, children }: SidebarIconButtonProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const className = cn(
		ICON_BTN,
		DOCK_BTN,
		FOCUS_RING,
		ICON_HOVER,
		"relative",
		active && "bg-[color-mix(in_oklab,var(--primary)_16%,transparent)] text-primary hover:text-primary",
	);

	return (
		<Tooltip.Trigger
			label={label}
			shortcut={shortcut}
			render={
				to === undefined ? (
					<m.button
						type="button"
						onClick={onClick}
						onFocus={onIntent}
						aria-label={label}
						onPointerEnter={onIntent}
						className={className}
						whileTap={tapProp(reduce)}
					>
						{children}
					</m.button>
				) : (
					<MotionLink to={to} draggable={false} aria-label={label} className={className} whileTap={tapProp(reduce)} aria-current={active ? "page" : undefined}>
						{children}
					</MotionLink>
				)
			}
		/>
	);
}
