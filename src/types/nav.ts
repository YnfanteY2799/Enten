import type { Mode, QueuedTransfer, SourceHealth, Transfer } from "@/types/common.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { ComponentType, ReactNode } from "react";

/** `more` is RC-12's unlabeled second group (Calendar … Music); it and `connections` render as smaller rows. */
type SidebarGroup = "main" | "more" | "connections";
export type FlyoutBodyProps = { data: FlyoutData; item: SidebarItemDef };

/**
 * A nav item's rail flyout card body. Items without one get the plain card (title, kanji, description).
 * Built-ins live in `FLYOUT_SLOTS`; a new section can declare its own beside its nav item.
 */
export type FlyoutSlot = {
	/** Dynamic import of the body component, so it stays out of the main chunk. */
	load: () => Promise<{ default: ComponentType<FlyoutBodyProps> }>;
	/** Live summary under the title. Defaults to the item's `description`. */
	line?: (data: FlyoutData, t: IntlState["t"]) => string;
	/** Print what decides the download speed under the summary. */
	power?: boolean;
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
	/** Message id of the row's name; `resolveNav` turns it into `label`. */
	labelKey: string;
	icon: NavIcon;
	badge?: NavBadgeSource;
	/** The mode that has the page, when only one does. */
	only?: Mode;
};

/** A child row with its name and badge resolved. */
export type SidebarChildDef = Omit<NavChildDef, "badge" | "labelKey"> & { label: string; badge?: ReactNode };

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

/** A nav entry as declared in `pages/index.tsx`. `resolveNav` turns its message ids and badge functions into a `SidebarItemDef`. */
export type NavItemDef = Omit<SidebarItemDef, "badge" | "children" | "label" | "description"> & {
	/** Message id of the name, so the sidebar and ⌘K follow the app's language. */
	labelKey: string;
	/** Message id of the plain flyout's line. */
	descriptionKey?: string;
	badge?: NavBadgeSource;
	children?: ReadonlyArray<NavChildDef>;
};

type SyncPreview = { connected: Array<string>; conflicts: number; lastSync?: string };
type FollowedItem = { id: string; title: string; meta: string; isNew?: boolean };
type LibraryItem = { id: string; title: string; progress: string; pct: number };

export type SidebarData = {
	following: Array<FollowedItem>;
	sources: Array<SourceHealth>;
	library: Array<LibraryItem>;
	/**
	 * What is in flight, without its numbers: this object reaches the whole sidebar, and the numbers change every second.
	 * A part that shows them reads them itself (`useLiveTransfers`).
	 */
	transfers: Array<QueuedTransfer>;
	/** Files of the mode that need a series. */
	unsorted: number;
	sync: SyncPreview;
};

/** The same for an open flyout card, which is small and shows the live numbers. */
export type FlyoutData = Omit<SidebarData, "transfers"> & { transfers: Array<Transfer> };
