import type { ComponentType, ReactNode } from "react";

export type Mode = "anime" | "manga";
export type Hemisphere = "north" | "south";
export type SidebarGroup = "main" | "connections";

export type FlyoutKind = "tooltip" | "downloads" | "transfer-detail" | "following" | "library" | "sources" | "sync";

export type SidebarItemDef = {
	id: string;
	label: string;
	/** Japanese ruby, e.g. 源 / 同期 */
	hint?: string;
	shortcut?: string;
	badge?: ReactNode;
	group: SidebarGroup;
	flyout?: FlyoutKind;
	icon: ComponentType<{ className?: string; weight?: "regular" | "fill" | "bold" }>;
};

export type Transfer = { id: string; title: string; label: string; pct: number; speed: number; state: "downloading" | "paused" | "queued" };
export type SourceHealth = { id: string; name: string; health: "ok" | "slow" | "failing"; latency: number };
export type SyncPreview = { connected: Array<string>; conflicts: number; lastSync?: string };
export type FollowedItem = { id: string; title: string; meta: string; isNew?: boolean };
export type LibraryItem = { id: string; title: string; progress: string; pct: number };

export type SidebarData = {
	following: Array<FollowedItem>;
	sources: Array<SourceHealth>;
	library: Array<LibraryItem>;
	transfers: Array<Transfer>;
	sync: SyncPreview;
};

export const DEFAULT_NAV_IDS = {
	downloads: "downloads",
	following: "following",
	library: "library",
	sources: "sources",
	search: "search",
	home: "home",
	sync: "sync",
} as const;

export const EMPTY_SIDEBAR_DATA: SidebarData = { sync: { connected: [], conflicts: 0 }, transfers: [], following: [], library: [], sources: [] };
