import { BRAND, FOCUS_RING, ICON_BTN, ICON_HOVER, SIDEBAR_HEADER, tapProp } from "../utils/chrome.ts";
import { SidebarSimpleIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { m } from "motion/react";
import Enso from "../Enso.tsx";

import type { Mode } from "../utils/types.ts";
import type { ReactNode } from "react";

type SidebarHeaderProps = {
	headerEnter: Record<string, unknown>;
	onNavigateHome: () => void;
	forceCollapsed: boolean;
	onToggle: () => void;
	collapsed: boolean;
	fineHover: boolean;
	reduce: boolean;
	mode: Mode;
};

/**
 * Brand mark, title, and the pointer collapse control.
 *
 * @example
 * ```tsx
 * <SidebarHeader mode={mode} collapsed={collapsed} onNavigateHome={goHome} onToggle={toggle} ... />
 * ```
 */
export default function SidebarHeader(props: SidebarHeaderProps): ReactNode {
	// Props
	const { mode, collapsed, forceCollapsed, fineHover, reduce, headerEnter, onNavigateHome, onToggle } = props;

	return (
		<m.div className={SIDEBAR_HEADER} {...headerEnter}>
			<m.button
				type="button"
				aria-label="Enten home"
				onClick={onNavigateHome}
				whileTap={tapProp(reduce)}
				className={cn(BRAND, FOCUS_RING)}
				whileHover={fineHover ? ICON_HOVER : undefined}>
				<Enso size={30} mode={mode} />
				<span className={cn("flex items-baseline gap-2 whitespace-nowrap", collapsed && "sr-only")}>
					<span className="font-heading text-[21px] font-bold tracking-[0.18em]">ENTEN</span>
					<span className="font-heading text-[11px] tracking-[0.2em] text-muted-foreground">円点</span>
				</span>
			</m.button>
			{!forceCollapsed && (
				<m.button
					type="button"
					onClick={onToggle}
					aria-expanded={!collapsed}
					whileTap={tapProp(reduce)}
					aria-keyshortcuts="Control+B Meta+B"
					className={cn(ICON_BTN, FOCUS_RING)}
					whileHover={fineHover ? ICON_HOVER : undefined}
					aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
					<SidebarSimpleIcon className="size-4.5" weight={collapsed ? "fill" : "regular"} />
				</m.button>
			)}
		</m.div>
	);
}
