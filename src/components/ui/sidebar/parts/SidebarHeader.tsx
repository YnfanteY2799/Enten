import { BRAND, ICON_BTN, ICON_HOVER, TOGGLE_BTN, tapProp } from "../utils/chrome.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useCollapseChrome, useCollapseMotion } from "../utils/useCollapseMotion.ts";
import { type MotionStyle, useTransform, m } from "motion/react";
import { SidebarSimpleIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import EntenIcon from "@/components/ui/animated/Icons/Brand/EntenIcon.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import MotionLink from "./MotionLink.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type SidebarHeaderProps = {
	headerEnter: Record<string, unknown>;
	onToggle: () => void;
	collapsed: boolean;
	reduce: boolean;
	/** Kept for callers; the app mark colours itself from the palette. */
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
	const { reduce, headerEnter, onToggle } = props;

	// Hooks
	const title = useCollapseChrome(0);
	const t = useT();
	const { width, progress } = useCollapseMotion();
	// The toggle crosses the title's place on its way out, so the title waits for it to pass.
	const titleOpacity = useTransform(progress, [0.65, 0.95], [0, 1]);
	const height = useTransform(progress, [0, 1], [92, 40]);
	// Expanded: the 36px toggle drops 2px so its centre meets the 40px brand row.
	const toggleY = useTransform(progress, [0, 1], [52, 2]);
	const brandX = useTransform([width, progress], (values: Array<number>): number => brandOffsetX(values[0] ?? 0, values[1] ?? 0));
	const toggleX = useTransform([width, progress], (values: Array<number>): number => toggleOffsetX(values[0] ?? 0, values[1] ?? 0));

	return (
		<m.div className="relative mb-4 w-full" style={{ height }} {...headerEnter}>
			<MotionLink
				to="/"
				draggable={false}
				aria-label={t("sidebar.home")}
				whileTap={tapProp(reduce)}
				style={{ x: brandX } as MotionStyle}
				className={cn(BRAND, FOCUS_RING, ICON_HOVER, "absolute top-0 left-0 h-10 gap-0.5")}
			>
				<span className="grid size-10 shrink-0 place-items-center leading-none [&_svg]:block">
					{/* The app mark: its intro plays once, then it holds still so it does not pull the eye from the nav. */}
					<EntenIcon size="lg" title={null} transparentBg spin={false} animateInView={false} entranceAnimation="simple" className="size-[30px]" />
				</span>
				<m.span
					style={{ ...title, opacity: titleOpacity } as MotionStyle}
					className="flex shrink-0 items-baseline gap-2 pr-2 whitespace-nowrap group-data-[collapsed]/sidebar:pointer-events-none"
				>
					<span className="relative -top-px font-heading text-[19px] leading-none font-bold tracking-[0.16em]">ENTEN</span>
					<span className="relative -top-px font-heading text-[11px] leading-none tracking-[0.2em] text-muted-foreground">淵天</span>
				</m.span>
			</MotionLink>
			{/* No tooltip on purpose: the glyph says it, and the label kept popping up over the page after every toggle. */}
			<m.button
				type="button"
				onClick={onToggle}
				aria-expanded={!props.collapsed}
				whileTap={tapProp(reduce)}
				style={{ x: toggleX, y: toggleY } as MotionStyle}
				aria-keyshortcuts="Control+B Meta+B"
				className={cn(ICON_BTN, FOCUS_RING, TOGGLE_BTN, ICON_HOVER, "absolute top-0 left-0")}
				aria-label={t(props.collapsed ? "sidebar.expand" : "sidebar.collapse")}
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
