import type { NavItemDef, SidebarData, SidebarItemDef } from "./utils.ts";

/** Turn the declared nav into sidebar rows: badge functions run against the live sidebar data. */
export function resolveNav(nav: ReadonlyArray<NavItemDef>, data: SidebarData): Array<SidebarItemDef> {
	return nav.map((item): SidebarItemDef => ({ ...item, badge: typeof item.badge === "function" ? item.badge(data) : item.badge }));
}
