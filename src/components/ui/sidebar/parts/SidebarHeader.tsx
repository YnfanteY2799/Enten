import { BRAND, FOCUS_RING, ICON_BTN, ICON_HOVER, tapProp } from "../utils/chrome.ts";
import { useCollapseChrome, useCollapseMotion } from "../utils/useCollapseMotion.ts";
import { type MotionStyle, useTransform, m } from "motion/react";
import { SidebarSimpleIcon } from "@phosphor-icons/react";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { shortcutLabel } from "../utils/shortcutLabel.ts";
import { DURATION, EASE_OUT } from "../utils/motion.ts";
import { cn } from "@/utils/functions/helpers.ts";
import Enso from "./Enso.tsx";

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
 * Brand mark, title (ENTEN 淵天, as in RC-12), and the pointer collapse control,
 * whose glyph turns 180° to point the way it will move.
 *
 * Trap: the logo and toggle are positioned from the shared width motion value
 * so they can restack from a row into a centered column without a layout jump.
 *
 * @example
 * ```tsx
 * <SidebarHeader mode={mode} collapsed={collapsed} onNavigateHome={goHome} onToggle={toggle} ... />
 * ```
 */
export default function SidebarHeader(props: SidebarHeaderProps): ReactNode {
	// Props
	const { mode, forceCollapsed, fineHover, reduce, headerEnter, onNavigateHome, onToggle } = props;

	// Hooks
	const title = useCollapseChrome(0);
	const { width, progress } = useCollapseMotion();
	const height = useTransform(progress, [0, 1], [92, 40]);
	const toggleY = useTransform(progress, [0, 1], [52, 0]);
	const brandX = useTransform([width, progress], (values: Array<number>): number => brandOffsetX(values[0] ?? 0, values[1] ?? 0));
	const toggleX = useTransform([width, progress], (values: Array<number>): number => toggleOffsetX(values[0] ?? 0, values[1] ?? 0));

	return (
		<m.div className="relative mb-5 w-full" style={{ height }} {...headerEnter}>
			<m.button
				type="button"
				aria-label="Enten home"
				onClick={onNavigateHome}
				whileTap={tapProp(reduce)}
				style={{ x: brandX } as MotionStyle}
				className={cn(BRAND, FOCUS_RING, "absolute top-0 left-0 h-10")}
				whileHover={fineHover ? ICON_HOVER : undefined}
			>
				<span className="grid size-10 shrink-0 place-items-center leading-none [&_svg]:block">
					<Enso size={30} mode={mode} />
				</span>
				<m.span style={title as MotionStyle} className="flex items-baseline gap-2 overflow-hidden pr-2 whitespace-nowrap">
					<span className="font-heading text-[21px] font-bold tracking-[0.18em]">ENTEN</span>
					<span className="font-heading text-[11px] tracking-[0.2em] text-muted-foreground">淵天</span>
				</m.span>
			</m.button>
			{!forceCollapsed && (
				<Tooltip.Trigger
					label={props.collapsed ? "Expand sidebar" : "Collapse sidebar"}
					shortcut={shortcutLabel("B")}
					render={
						<m.button
							type="button"
							onClick={onToggle}
							aria-expanded={!props.collapsed}
							whileTap={tapProp(reduce)}
							style={{ x: toggleX, y: toggleY } as MotionStyle}
							aria-keyshortcuts="Control+B Meta+B"
							className={cn(ICON_BTN, FOCUS_RING, "absolute top-0 left-0")}
							whileHover={fineHover ? ICON_HOVER : undefined}
							aria-label={props.collapsed ? "Expand sidebar" : "Collapse sidebar"}
						>
							<m.span
								initial={false}
								className="grid place-items-center"
								animate={{ rotate: props.collapsed ? 180 : 0 }}
								transition={reduce ? { duration: 0 } : { duration: DURATION.tooltip, ease: EASE_OUT }}
							>
								<SidebarSimpleIcon className="size-4.5" weight={props.collapsed ? "fill" : "regular"} />
							</m.span>
						</m.button>
					}
				/>
			)}
		</m.div>
	);
}

function brandOffsetX(width: number, progress: number): number {
	const inner = width - 24;
	const collapsedX = Math.max(0, (inner - 40) / 2);
	return collapsedX * (1 - progress);
}

function toggleOffsetX(width: number, progress: number): number {
	const inner = width - 24;
	const collapsedX = Math.max(0, (inner - 40) / 2);
	const expandedX = Math.max(0, inner - 36);
	return collapsedX + (expandedX - collapsedX) * progress;
}
