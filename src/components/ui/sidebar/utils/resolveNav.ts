import type { NavBadgeSource, NavItemDef, SidebarData, SidebarItemDef } from "@/types/nav.ts";
import type { ReactNode } from "react";

function resolveBadge(badge: NavBadgeSource | undefined, data: SidebarData): ReactNode {
	return typeof badge === "function" ? badge(data) : badge;
}

/** Turn the declared nav into sidebar rows: badge functions (items and children) run against the live sidebar data. */
export function resolveNav(nav: ReadonlyArray<NavItemDef>, data: SidebarData): Array<SidebarItemDef> {
	return nav.map(
		(item): SidebarItemDef => ({
			...item,
			badge: resolveBadge(item.badge, data),
			children: item.children?.map((child) => ({ ...child, badge: resolveBadge(child.badge, data) })),
		}),
	);
}
