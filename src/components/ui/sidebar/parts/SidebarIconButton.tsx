import { FOCUS_RING, ICON_BTN, ICON_HOVER, tapProp } from "../utils/chrome.ts";
import { useFineHover } from "../utils/useFineHover.ts";
import { m, useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type SidebarIconButtonProps = { label: string; onClick: () => void; active?: boolean; children: ReactNode };

/**
 * Small footer / header icon button with hover sheen and press scale.
 *
 * Trap: `whileHover` is skipped on coarse pointers via `useFineHover`.
 *
 * @example
 * ```tsx
 * <SidebarIconButton label="Settings" onClick={openSettings}>
 *   <GearSixIcon className="size-[18px]" />
 * </SidebarIconButton>
 * ```
 */
export default function SidebarIconButton({ label, onClick, active, children }: SidebarIconButtonProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());
	const fineHover = useFineHover();

	return (
		<m.button
			type="button"
			onClick={onClick}
			aria-label={label}
			whileTap={tapProp(reduce)}
			whileHover={fineHover ? ICON_HOVER : undefined}
			className={cn(ICON_BTN, FOCUS_RING, active && "bg-foreground/[0.07] text-foreground")}>
			{children}
		</m.button>
	);
}
