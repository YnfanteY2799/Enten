import type { NavBadgeSource, NavItemDef, SidebarData, SidebarItemDef } from "@/types/nav.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { ReactNode } from "react";

function resolveBadge(badge: NavBadgeSource | undefined, data: SidebarData): ReactNode {
	return typeof badge === "function" ? badge(data) : badge;
}

/** Turn the declared nav into sidebar rows: names in the app's language, and badge functions (items and children) run against the live sidebar data. */
export function resolveNav(nav: ReadonlyArray<NavItemDef>, data: SidebarData, t: IntlState["t"]): Array<SidebarItemDef> {
	return nav.map(
		({ labelKey, descriptionKey, ...item }): SidebarItemDef => ({
			...item,
			label: t(labelKey),
			description: descriptionKey === undefined ? undefined : t(descriptionKey),
			badge: resolveBadge(item.badge, data),
			children: item.children?.map(({ labelKey: childKey, ...child }) => ({ ...child, label: t(childKey), badge: resolveBadge(child.badge, data) })),
		}),
	);
}
