import { cloneElement, isValidElement, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { CHILD_ITEM, CHILD_ITEM_HOVER, FOCUS_RING, NAV_ICON } from "../utils/chrome.ts";
import { CaretRightIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { AnimatePresence } from "motion/react";
import { pathForId } from "../utils/utils.ts";
import MotionLink from "./MotionLink.tsx";

import type { SidebarChildDef } from "../utils/utils.ts";

type SidebarChildItemProps = {
	child: SidebarChildDef;
	active: boolean;
	tabIndex: number;
	onFocus: () => void;
	itemRef: (el: HTMLAnchorElement | null) => void;
	onKeyDown: (e: KeyboardEvent<HTMLAnchorElement>) => void;
};

/**
 * One child row under an expanded nav item: small icon, label, and a chevron when active.
 * The active pill is the group's hashira wash, measured onto this row.
 *
 * @example
 * ```tsx
 * <SidebarChildItem child={child} active={false} tabIndex={-1} itemRef={ref} onFocus={focus} onKeyDown={onKey} />
 * ```
 */
export default function SidebarChildItem({ child, active, tabIndex, itemRef, onFocus, onKeyDown }: SidebarChildItemProps): ReactNode {
	// Constants
	const Icon = child.icon;
	const badge = isValidElement(child.badge) ? cloneElement(child.badge as ReactElement, { key: "badge" }) : child.badge;

	return (
		<li className="flex">
			<MotionLink
				ref={itemRef}
				draggable={false}
				onFocus={onFocus}
				tabIndex={tabIndex}
				onKeyDown={onKeyDown}
				to={pathForId(child.id)}
				data-nav-child={child.id}
				aria-current={active ? "page" : undefined}
				className={cn(CHILD_ITEM, FOCUS_RING, active ? "text-foreground" : cn("text-muted-foreground", CHILD_ITEM_HOVER))}
			>
				<span className={cn(NAV_ICON, "size-4", active && "text-primary")}>
					<Icon weight={active ? "fill" : "regular"} className="size-4" />
					<AnimatePresence>{badge}</AnimatePresence>
				</span>
				<span className="min-w-0 flex-1 truncate">{child.label}</span>
				{active && <CaretRightIcon weight="bold" className="size-3 shrink-0 text-primary" />}
			</MotionLink>
		</li>
	);
}
