import { cloneElement, isValidElement, useRef, useState, type PointerEvent, type ReactElement, type ReactNode } from "react";
import { NAV_HOVER, NAV_ITEM, RAIL_CHILD_DOT, tapProp } from "../utils/chrome.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useCollapseChrome, useCollapseMotion, useRowMorph } from "../utils/useCollapseMotion.ts";
import SidebarItemLabel from "./SidebarItemLabel.tsx";
import SidebarItemWash from "./SidebarItemWash.tsx";
import SidebarItemIcon from "./SidebarItemIcon.tsx";
import useHoverCapable from "@/utils/hooks/useHoverCapable.ts";
import { useRoleEnter } from "../utils/entrance.ts";
import { m, useReducedMotion, useTransform } from "motion/react";
import { cn, pathForId } from "@/utils/functions/helpers.ts";
import MotionLink from "./MotionLink.tsx";

import type { SidebarItemProps } from "../utils/sidebar-types.ts";
import type { NavBadgeProps } from "../utils/sidebar-types.ts";
import type { MotionStyle } from "motion/react";

/**
 * One sidebar row: icon, label, optional badge, hover wash and pointer sheen.
 *
 * Trap: sheen tracking and hover styles run only for fine pointers. The badge
 * receives `enterIndex` so its pop can stagger with the row entrance. Labels
 * stay mounted and fade with the collapse preset instead of `display: none`.
 * The row's shape follows the shell width (`useRowMorph`), never `collapsed`: snapping it
 * threw every icon 15px up before the rail had moved, and cut the labels off in one frame.
 *
 * @example
 * ```tsx
 * <SidebarItem item={item} active collapsed={false} onOpenFlyout={open} onCloseFlyout={close} onFocus={focus} onKeyDown={onKey} />
 * ```
 */
export default function SidebarItem(props: SidebarItemProps): ReactNode {
	// Props
	const {
		item,
		active,
		collapsed,
		dense = false,
		trailing = false,
		enterIndex = 0,
		itemRef,
		tabIndex = 0,
		onOpenFlyout,
		onCloseFlyout,
		onFocus,
		onKeyDown,
	} = props;

	// Refs
	const sheenRef = useRef<HTMLSpanElement>(null);

	// State
	const [hovered, setHovered] = useState<boolean>(false);
	const [pressed, setPressed] = useState<boolean>(false);

	// Hooks
	const fineHover = useHoverCapable();
	const reduce = Boolean(useReducedMotion());
	const label = useCollapseChrome(enterIndex);
	const enter = useRoleEnter("nav", enterIndex);
	const shape = useRowMorph(dense);
	const { progress } = useCollapseMotion();
	const railDot = useTransform(progress, [0, 0.35], [0.45, 0]);

	// Constants
	const washOn = !active && (hovered || pressed);
	const badge = isValidElement(item.badge) ? cloneElement(item.badge as ReactElement<NavBadgeProps>, { enterIndex, key: "badge" }) : item.badge;

	// Functions
	function onPointerMove(e: PointerEvent<HTMLAnchorElement>): void {
		const sheen = sheenRef.current;
		if (!sheen || !fineHover) return;
		const r = e.currentTarget.getBoundingClientRect();
		sheen.style.transform = `translate(${e.clientX - r.x}px, ${e.clientY - r.y}px) translate(-50%, -50%)`;
	}

	return (
		<MotionLink
			ref={itemRef}
			draggable={false}
			onFocus={onFocus}
			to={pathForId(item.id)}
			tabIndex={tabIndex}
			onKeyDown={onKeyDown}
			id={`enten-nav-${item.id}`}
			onMouseEnter={onOpenFlyout}
			onMouseLeave={onCloseFlyout}
			onPointerMove={onPointerMove}
			aria-current={active ? "page" : undefined}
			aria-label={collapsed ? item.label : undefined}
			data-trailing={trailing || undefined}
			onHoverStart={(): void => {
				if (fineHover) setHovered(true);
			}}
			onHoverEnd={(): void => setHovered(false)}
			onTapStart={(): void => setPressed(true)}
			onTap={(): void => setPressed(false)}
			onTapCancel={(): void => setPressed(false)}
			whileTap={tapProp(reduce)}
			style={{ ...shape, overflow: "hidden" } as MotionStyle}
			className={cn(
				NAV_ITEM,
				FOCUS_RING,
				"group/nav group-data-[entrance-preset=shoji]/sidebar:origin-left",
				active ? "text-foreground" : cn("text-muted-foreground", NAV_HOVER),
			)}
			{...enter}
		>
			<SidebarItemWash washOn={washOn} reduce={reduce} sheenRef={sheenRef} />
			<SidebarItemIcon icon={item.icon} icon3d={item.icon3d} collapsed={collapsed} active={active} badge={badge} />
			{trailing && <m.span aria-hidden className={RAIL_CHILD_DOT} style={{ opacity: railDot }} />}
			<SidebarItemLabel chrome={label as MotionStyle} collapsed={collapsed} text={item.label} hint={item.hint} dense={dense} trailing={trailing} />
		</MotionLink>
	);
}
