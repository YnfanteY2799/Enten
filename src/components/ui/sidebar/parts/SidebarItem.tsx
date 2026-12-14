import { cloneElement, isValidElement, useRef, useState, type PointerEvent, type ReactElement, type ReactNode } from "react";
import { FOCUS_RING, NAV_ITEM, NAV_ITEM_TILE, RAIL_CHILD_DOT, tapProp } from "../utils/chrome.ts";
import { useCollapseChrome } from "../utils/useCollapseMotion.ts";
import SidebarItemLabel from "./SidebarItemLabel.tsx";
import SidebarItemWash from "./SidebarItemWash.tsx";
import SidebarItemIcon from "./SidebarItemIcon.tsx";
import useFineHover from "../utils/useFineHover.ts";
import { useRoleEnter } from "../utils/entrance.ts";
import { useReducedMotion } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";
import { pathForId } from "../utils/utils.ts";
import MotionLink from "./MotionLink.tsx";

import type { SidebarItemProps } from "../utils/sidebar-types.ts";
import type { NavBadgeProps } from "../utils/sidebar-types.ts";
import type { MotionStyle } from "motion/react";

const COLLAPSED_STYLE = { overflow: "hidden", width: 40, height: 40, marginLeft: 6, paddingLeft: 0, paddingRight: 0, gap: 0 } as MotionStyle;
const EXPANDED_STYLE = { overflow: "hidden", marginLeft: 0 } as MotionStyle;

/**
 * One sidebar row: icon, label, optional badge, hover wash and pointer sheen.
 *
 * Trap: sheen tracking and hover styles run only for fine pointers. The badge
 * receives `enterIndex` so its pop can stagger with the row entrance. Labels
 * stay mounted and fade with the collapse preset instead of `display: none`.
 * Row size snaps with `collapsed`; the shell width spring carries the motion so
 * we do not double-morph padding/width on every item.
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
	const fineHover = useFineHover();
	const reduce = Boolean(useReducedMotion());
	const label = useCollapseChrome(enterIndex);
	const enter = useRoleEnter("nav", enterIndex);

	// Constants
	const washOn = !active && (hovered || pressed);
	const badge = isValidElement(item.badge) ? cloneElement(item.badge as ReactElement<NavBadgeProps>, { enterIndex, key: "badge" }) : item.badge;

	// Functions
	function onPointerMove(e: PointerEvent<HTMLAnchorElement>): void {
		const sheen = sheenRef.current;
		if (!sheen || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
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
			onHoverStart={(): void => {
				if (fineHover) setHovered(true);
			}}
			onHoverEnd={(): void => setHovered(false)}
			onTapStart={(): void => setPressed(true)}
			onTap={(): void => setPressed(false)}
			onTapCancel={(): void => setPressed(false)}
			whileHover={fineHover && !active ? { color: "var(--foreground)" } : undefined}
			whileTap={tapProp(reduce)}
			style={collapsed ? COLLAPSED_STYLE : EXPANDED_STYLE}
			className={cn(
				NAV_ITEM,
				dense && "h-10",
				FOCUS_RING,
				"group/nav group-data-[entrance-preset=shoji]/sidebar:origin-left",
				collapsed && "grid size-10 place-items-center p-0",
				collapsed && active && NAV_ITEM_TILE,
				active ? "text-foreground" : "text-muted-foreground",
			)}
			{...enter}
		>
			<SidebarItemWash active={active} washOn={washOn} reduce={reduce} sheenRef={sheenRef} />
			<SidebarItemIcon icon={item.icon} icon3d={item.icon3d} collapsed={collapsed} active={active} badge={badge} />
			{collapsed && trailing && <span aria-hidden className={RAIL_CHILD_DOT} />}
			<SidebarItemLabel chrome={label as MotionStyle} collapsed={collapsed} text={item.label} hint={item.hint} dense={dense} trailing={trailing} />
		</MotionLink>
	);
}
