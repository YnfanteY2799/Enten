import type { SidebarData } from "@/types/nav.ts";

// Consts

export const EMPTY_SIDEBAR_DATA: SidebarData = { sync: { connected: [], conflicts: 0 }, transfers: [], following: [], library: [], sources: [] };

/** Apple platforms use ⌘ for the shortcut modifier; everything else uses Ctrl. */
// ponytail: a platform sniff is enough for a tooltip hint, and it matches the RC-12 prototype.
const APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

// Functions

/**
 * Tooltip text for a ⌘/Ctrl shortcut: `⌘B` on Apple platforms, `Ctrl B` elsewhere.
 * Only use it for shortcuts that are actually bound (⌘/Ctrl+B in `MainAppProvider`, ⌘/Ctrl+K in the palette).
 *
 * @example
 * ```ts
 * shortcutLabel("B"); // "Ctrl B"
 * ```
 */
export function shortcutLabel(key: string): string {
	return APPLE ? `⌘${key}` : `Ctrl ${key}`;
}

/**
 * Router path for a nav id: `home` is `/`, everything else is the PascalCase app route with its query kept.
 *
 * @example
 * ```ts
 * pathForId("settings?g=general"); // "/Settings?g=general"
 * ```
 */
export function pathForId(id: string): string {
	if (id === "home") return "/";
	const [path = "", query] = id.split("?");
	const route = `/${path.slice(0, 1).toUpperCase()}${path.slice(1)}`;
	return query ? `${route}?${query}` : route;
}

/**
 * Link target for a nav child, normalised so the row, the active match and the palette agree.
 * Routes with or without the leading slash work; a trailing `key=value` path segment becomes a query param
 * (the router only has plain routes, so `Library/f=all` links to `/Library?f=all`).
 *
 * @example
 * ```ts
 * childHref({ id: "library-all", to: "Library/f=all" }); // "/Library?f=all"
 * childHref({ id: "library-sets", to: "Library/Collections" }); // "/Library/Collections"
 * childHref({ id: "settings?g=general" }); // "/Settings?g=general"
 * ```
 */
export function childHref(child: { id: string; to?: string }): string {
	const raw = child.to === undefined || child.to === "" ? child.id : child.to;
	const [pathPart = "", ...rest] = raw.split("?");
	const params = new URLSearchParams(rest.join("?"));
	const segments = pathPart.split("/").filter((segment) => segment !== "");
	const pairs: Array<string> = [];
	while (segments.length > 1 && (segments[segments.length - 1] ?? "").includes("=")) pairs.unshift(segments.pop() ?? "");
	for (const [key, value] of new URLSearchParams(pairs.join("&"))) params.set(key, value);
	const path = pathPart.startsWith("/") ? `/${segments.join("/")}` : pathForId(segments.join("/"));
	const query = params.toString();
	return query === "" ? path : `${path}?${query}`;
}
