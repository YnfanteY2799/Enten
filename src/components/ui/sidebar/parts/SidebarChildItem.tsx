import { cloneElement, isValidElement, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { CHILD_ITEM, CHILD_ITEM_HOVER, tapProp } from "../utils/chrome.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn, childHref } from "@/utils/functions/helpers.ts";
import { AnimatePresence, useReducedMotion } from "motion/react";
import MotionLink from "./MotionLink.tsx";

import type { SidebarChildDef } from "@/types/nav.ts";
import type { NavBadgeProps } from "../utils/sidebar-types.ts";

type SidebarChildItemProps = {
	child: SidebarChildDef;
	active: boolean;
	tabIndex: number;
	onFocus: () => void;
	itemRef: (el: HTMLAnchorElement | null) => void;
	onKeyDown: (e: KeyboardEvent<HTMLAnchorElement>) => void;
};

/**
 * One child row under an expanded nav item: a 16px icon and a 13px label, muted until active.
 * The active pill is the group's hashira wash, measured onto this row; a badge sits at the row's right end, never over the icon.
 *
 * @example
 * ```tsx
 * <SidebarChildItem child={child} active={false} tabIndex={-1} itemRef={ref} onFocus={focus} onKeyDown={onKey} />
 * ```
 */
export default function SidebarChildItem({ child, active, tabIndex, itemRef, onFocus, onKeyDown }: SidebarChildItemProps): ReactNode {
	// Hooks
	const reduce = Boolean(useReducedMotion());

	// Constants
	const Icon = child.icon;
	const badge = isValidElement(child.badge) ? cloneElement(child.badge as ReactElement<NavBadgeProps>, { key: "badge", inline: true }) : child.badge;

	return (
		<li className="flex pl-10">
			<MotionLink
				ref={itemRef}
				draggable={false}
				onFocus={onFocus}
				tabIndex={tabIndex}
				onKeyDown={onKeyDown}
				to={childHref(child)}
				whileTap={tapProp(reduce)}
				data-nav-child={child.id}
				aria-current={active ? "page" : undefined}
				className={cn(CHILD_ITEM, FOCUS_RING, active ? "font-medium text-foreground" : cn("text-muted-foreground", CHILD_ITEM_HOVER))}
			>
				<span className={cn("grid size-4 shrink-0 place-items-center [&_svg]:block", active && "text-primary")}>
					<Icon weight="regular" className="size-4" />
				</span>
				{/* Not flex-1: the crest reads where the text ends from this span's width. `truncate` cuts what hangs below the line, so it needs its height. */}
				<span data-crest-text className="mr-auto min-w-0 truncate leading-5">
					{child.label}
				</span>
				<AnimatePresence>{badge}</AnimatePresence>
			</MotionLink>
		</li>
	);
}
