import { BRAND, FOCUS_RING, ICON_BTN, ICON_HOVER, TOGGLE_BTN, tapProp } from "../utils/chrome.ts";
import { useCollapseChrome, useCollapseMotion } from "../utils/useCollapseMotion.ts";
import Tooltip from "@/components/ui/animated/overlay/tooltip/index.tsx";
import { type MotionStyle, useTransform, m } from "motion/react";
import { SidebarSimpleIcon } from "@phosphor-icons/react";
import { shortcutLabel } from "../utils/utils.ts";
import { cn } from "@/utils/functions/helpers.ts";
import Enso from "./Enso.tsx";
import MotionLink from "./MotionLink.tsx";

import type { Mode } from "../utils/utils.ts";
import type { ReactNode } from "react";

type SidebarHeaderProps = {
	headerEnter: Record<string, unknown>;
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
 * Layout (expanded): the ring is centred over the nav icon column and the wordmark starts on the
 * nav label column, so the header shares the rows' left grid. The toggle is a 36px ghost button
 * on the same centre line, with its right edge on the row pills' right edge.
 *
 * Trap: the logo and toggle are positioned from the shared width motion value
 * so they can restack from a row into a centered column without a layout jump.
 *
 * @example
 * ```tsx
 * <SidebarHeader mode={mode} collapsed={collapsed} onToggle={toggle} ... />
 * ```
 */
export default function SidebarHeader(props: SidebarHeaderProps): ReactNode {
	// Props
	const { mode, fineHover, reduce, headerEnter, onToggle } = props;

	// Hooks
	const title = useCollapseChrome(0);
	const { width, progress } = useCollapseMotion();
	const height = useTransform(progress, [0, 1], [92, 40]);
	// Expanded: the 36px toggle drops 2px so its centre meets the 40px brand row.
	const toggleY = useTransform(progress, [0, 1], [52, 2]);
	const brandX = useTransform([width, progress], (values: Array<number>): number => brandOffsetX(values[0] ?? 0, values[1] ?? 0));
	const toggleX = useTransform([width, progress], (values: Array<number>): number => toggleOffsetX(values[0] ?? 0, values[1] ?? 0));

	return (
		<m.div className="relative mb-5 w-full" style={{ height }} {...headerEnter}>
			<MotionLink
				to="/"
				draggable={false}
				aria-label="Enten home"
				whileTap={tapProp(reduce)}
				style={{ x: brandX } as MotionStyle}
				className={cn(BRAND, FOCUS_RING, "absolute top-0 left-0 h-10 gap-0.5")}
				whileHover={fineHover ? ICON_HOVER : undefined}
			>
				<span className="grid size-10 shrink-0 place-items-center leading-none [&_svg]:block">
					<Enso size={30} mode={mode} />
				</span>
				<m.span style={title as MotionStyle} className="flex items-baseline gap-2 overflow-hidden pr-2 whitespace-nowrap">
					<span className="relative -top-px font-heading text-[19px] leading-none font-bold tracking-[0.16em]">ENTEN</span>
					<span className="relative -top-px font-heading text-[10px] leading-none tracking-[0.22em] text-muted-foreground/80">淵天</span>
				</m.span>
			</MotionLink>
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
						className={cn(ICON_BTN, FOCUS_RING, TOGGLE_BTN, "absolute top-0 left-0")}
						whileHover={fineHover ? ICON_HOVER : undefined}
						aria-label={props.collapsed ? "Expand sidebar" : "Collapse sidebar"}
					>
						<m.span
							initial={false}
							className="grid place-items-center"
							animate={{ rotate: props.collapsed ? 180 : 0 }}
							transition={reduce ? { duration: 0 } : { type: "spring", visualDuration: 0.28, bounce: 0.35 }}
						>
							<SidebarSimpleIcon className="size-4.5" weight={props.collapsed ? "fill" : "regular"} />
						</m.span>
					</m.button>
				}
			/>
		</m.div>
	);
}

/** Expanded ring offset: centres the 24px ring on the nav icon column (x = 40 from the sidebar edge). */
const BRAND_EXPANDED_X = 8;

function brandOffsetX(width: number, progress: number): number {
	const inner = width - 24;
	const collapsedX = Math.max(0, (inner - 40) / 2);
	return collapsedX + (BRAND_EXPANDED_X - collapsedX) * progress;
}

function toggleOffsetX(width: number, progress: number): number {
	const inner = width - 24;
	const collapsedX = Math.max(0, (inner - 40) / 2);
	// The sidebar's 1px right border is inside its width, so the row pills end at inner - 1.
	const expandedX = Math.max(0, inner - 37);
	return collapsedX + (expandedX - collapsedX) * progress;
}
