import type { ComponentType, ReactNode } from "react";
import type { ScheduleNow } from "./schedule.ts";

// Types

export type Hemisphere = "north" | "south";
export type Mode = "anime" | "manga";

/** `more` is RC-12's unlabeled second group (Calendar … Music); it and `connections` render as smaller rows. */
type SidebarGroup = "main" | "more" | "connections";
export type FlyoutBodyProps = { data: SidebarData; item: SidebarItemDef };

/**
 * A nav item's rail flyout card body. Items without one get the plain card (title, kanji, description).
 * Built-ins live in `FLYOUT_SLOTS`; a new section can declare its own beside its nav item.
 */
export type FlyoutSlot = {
	/** Dynamic import of the body component, so it stays out of the main chunk. */
	load: () => Promise<{ default: ComponentType<FlyoutBodyProps> }>;
	/** Live summary under the title. Defaults to the item's `description`. */
	line?: (data: SidebarData, schedule: ScheduleNow) => string;
	/** Print the download schedule state under the summary. */
	schedule?: boolean;
	/** Wider card for long rows. */
	wide?: boolean;
};

/** Row icon: Phosphor-style, takes `weight` for the active fill. */
type NavIcon = ComponentType<{ className?: string; weight?: "regular" | "fill" | "bold" }>;

/**
 * A child row under a nav item (one level). `id` is its identity (refs, focus, open state).
 * Its route is `to` when set, else derived from `id` like an item's (`library/anime` → `/Library/anime`).
 */
export type NavChildDef = {
	id: string;
	/**
	 * Where the row links. A router path, with or without the leading slash, nested or with a query:
	 * `/Library/Collections`, `Library/Collections`, `/Library?f=all`. A trailing `key=value` segment is
	 * a query param (`Library/f=all` is `/Library?f=all`). Case of nested segments is kept; a leading
	 * segment without a slash gets `pathForId` casing. Defaults to `pathForId(id)`.
	 */
	to?: string;
	/** Selected on the bare parent path (`/Library`) when no child matches it more closely, e.g. an "All" row whose `to` carries a filter. */
	default?: true;
	label: string;
	icon: NavIcon;
	badge?: NavBadgeSource;
};

/** A child row with its badge resolved. */
export type SidebarChildDef = Omit<NavChildDef, "badge"> & { badge?: ReactNode };

export type SidebarItemDef = {
	id: string;
	label: string;

	/** Japanese ruby, e.g. 源 / 同期 */
	hint?: string;

	/** Only set a shortcut that is actually bound; the flyout and palette both print it. */
	shortcut?: string;

	badge?: ReactNode;
	group: SidebarGroup;
	flyout?: FlyoutSlot;

	/** Section kanji for the flyout header and watermark. `hint` wins when both are set. */
	kanji?: string;

	/** One line for the plain flyout: what this page is for. */
	description?: string;

	icon: NavIcon;

	/** Optional 3D icon for the collapsed rail tile: an image source or a component. Falls back to `icon`. */
	icon3d?: ComponentType<{ className?: string }> | string;

	/** Child rows, shown under the item in the expanded sidebar. */
	children?: ReadonlyArray<SidebarChildDef>;
};

/** A badge as declared in the nav: a node, or a function of the live sidebar data. */
export type NavBadgeSource = ReactNode | ((data: SidebarData) => ReactNode);

/** A nav entry as declared in `pages/index.tsx`. The shell resolves badge functions into a `SidebarItemDef`. */
export type NavItemDef = Omit<SidebarItemDef, "badge" | "children"> & { badge?: NavBadgeSource; children?: ReadonlyArray<NavChildDef> };

export type Transfer = { id: string; title: string; label: string; pct: number; speed: number; state: "downloading" | "paused" | "queued" };
export type SourceHealth = { id: string; name: string; health: "ok" | "slow" | "failing"; latency: number };
type SyncPreview = { connected: Array<string>; conflicts: number; lastSync?: string };
type FollowedItem = { id: string; title: string; meta: string; isNew?: boolean };
type LibraryItem = { id: string; title: string; progress: string; pct: number };

export type SidebarData = {
	following: Array<FollowedItem>;
	sources: Array<SourceHealth>;
	library: Array<LibraryItem>;
	transfers: Array<Transfer>;
	sync: SyncPreview;
};

/** Kinds of event the bell panel lists. Mirrors RC-12's notice kinds. */
export type NoticeKind = "completed" | "grabbed" | "nothing" | "source" | "conflict" | "reconnect" | "update" | "disk";

export type SidebarNotice = {
	kind: NoticeKind;
	title: string;
	read: boolean;
	body: string;
	id: string;

	/** `HH:mm` for today, else a day name. The panel groups on that. */
	at: string;

	/** Where the row goes, as a route without the leading slash (`downloads`, `sync?tab=conflicts`). */
	to?: string;
};

export type SidebarProfile = {
	kids?: boolean;
	glyph: string;
	name: string;
	id: string;

	/** Switching to this profile asks for the placeholder PIN. */
	pin?: boolean;

	/** oklch hue for the avatar gradient. */
	hue: number;
};

/** One half-hour of the bandwidth schedule: 0 full speed, 1 limited, 2 paused. */
export type ScheduleCell = 0 | 1 | 2;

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
