import { cloneElement, isValidElement, useRef, useState, type PointerEvent, type ReactElement, type ReactNode } from "react";
import { useCollapseChrome } from "../utils/useCollapseMotion.ts";
import { FOCUS_RING, NAV_ICON, NAV_ITEM, NAV_ITEM_TILE, tapProp } from "../utils/chrome.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import type { MotionStyle } from "motion/react";
import SidebarItemWash from "./SidebarItemWash.tsx";
import useFineHover from "../utils/useFineHover.ts";
import { useRoleEnter } from "../utils/entrance.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SidebarItemProps } from "../utils/sidebar-types.ts";
import type { NavBadgeProps } from "../utils/sidebar-types.ts";

/**
 * One sidebar row: icon, label, optional badge, hover wash and pointer sheen.
 *
 * Trap: sheen tracking and hover styles run only for fine pointers. The badge
 * receives `enterIndex` so its pop can stagger with the row entrance. Labels
 * stay mounted and fade with the collapse preset instead of `display: none`.
 *
 * @example
 * ```tsx
 * <SidebarItem item={item} active collapsed={false} onSelect={go} onOpenFlyout={open} onCloseFlyout={close} onFocus={focus} onKeyDown={onKey} />
 * ```
 */
export default function SidebarItem(props: SidebarItemProps): ReactNode {
	// Props
	const { item, active, collapsed, enterIndex = 0, buttonRef, tabIndex = 0, onSelect, onOpenFlyout, onCloseFlyout, onFocus, onKeyDown } = props;

	// Refs
	const sheenRef = useRef<HTMLSpanElement>(null);

	// State
	const [hovered, setHovered] = useState<boolean>(false);
	const [pressed, setPressed] = useState<boolean>(false);

	// Hooks
	const fineHover = useFineHover();
	const reduce = Boolean(useReducedMotion());
	const enter = useRoleEnter("nav", enterIndex);
	const label = useCollapseChrome(enterIndex);

	// Constants
	const Icon = item.icon;
	const washOn = !active && (hovered || pressed);
	const badge = isValidElement(item.badge) ? cloneElement(item.badge as ReactElement<NavBadgeProps>, { enterIndex, key: "badge" }) : item.badge;

	// Functions
	function onPointerMove(e: PointerEvent<HTMLButtonElement>): void {
		const sheen = sheenRef.current;
		if (!sheen) return;
		if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
		const r = e.currentTarget.getBoundingClientRect();
		sheen.style.transform = `translate(${e.clientX - r.x}px, ${e.clientY - r.y}px) translate(-50%, -50%)`;
	}

	return (
		<m.button
			ref={buttonRef}
			type="button"
			id={`enten-nav-${item.id}`}
			tabIndex={tabIndex}
			aria-current={active ? "page" : undefined}
			aria-label={collapsed ? item.label : undefined}
			onClick={onSelect}
			onFocus={onFocus}
			onKeyDown={onKeyDown}
			onMouseEnter={onOpenFlyout}
			onMouseLeave={onCloseFlyout}
			onPointerMove={onPointerMove}
			onHoverStart={(): void => {
				if (fineHover) setHovered(true);
			}}
			onHoverEnd={(): void => setHovered(false)}
			onTapStart={(): void => setPressed(true)}
			onTap={(): void => setPressed(false)}
			onTapCancel={(): void => setPressed(false)}
			whileHover={fineHover && !active ? { color: "var(--foreground)" } : undefined}
			whileTap={tapProp(reduce)}
			style={
				{
					overflow: "hidden",
					width: collapsed ? 40 : undefined,
					height: collapsed ? 40 : undefined,
					marginLeft: collapsed ? 6 : 0,
					paddingLeft: collapsed ? 0 : undefined,
					paddingRight: collapsed ? 0 : undefined,
					gap: collapsed ? 0 : undefined,
				} as MotionStyle
			}
			className={cn(
				NAV_ITEM,
				FOCUS_RING,
				"group/nav group-data-[entrance-preset=shoji]/sidebar:origin-left",
				collapsed && "grid size-10 place-items-center p-0",
				collapsed && active && NAV_ITEM_TILE,
				active ? "text-foreground" : "text-muted-foreground",
			)}
			{...enter}
		>
			<SidebarItemWash active={active} washOn={washOn} reduce={reduce} sheenRef={sheenRef} />
			<span className={cn(NAV_ICON, "shrink-0", active && "text-primary")}>
				<Icon weight={active ? "fill" : "regular"} className="size-5" />
				<AnimatePresence>{badge}</AnimatePresence>
			</span>
			<m.span
				style={label as MotionStyle}
				className={cn(
					"relative flex min-w-0 flex-1 items-baseline gap-2 overflow-hidden whitespace-nowrap",
					collapsed && "pointer-events-none absolute w-0 min-w-0 overflow-hidden opacity-0",
				)}
			>
				<span className="truncate text-[13.5px] font-medium">{item.label}</span>
				{item.hint && <span className="font-heading text-[11px] tracking-[0.14em] text-muted-foreground/80">{item.hint}</span>}
			</m.span>
		</m.button>
	);
}
