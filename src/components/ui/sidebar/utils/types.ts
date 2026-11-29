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
	icon: ComponentType<{ className?: string; weight?: "regular" | "fill" | "bold" }>;
	group: SidebarGroup;
	badge?: ReactNode;
	flyout?: FlyoutKind;
};

export type Transfer = {
	id: string;
	title: string;
	label: string;
	pct: number;
	speed: number;
	state: "downloading" | "paused" | "queued";
};

export type FollowedItem = {
	id: string;
	title: string;
	meta: string;
	isNew?: boolean;
};

export type LibraryItem = {
	id: string;
	title: string;
	progress: string;
	pct: number;
};

export type SourceHealth = {
	id: string;
	name: string;
	health: "ok" | "slow" | "failing";
	latency: number;
};

export type SyncPreview = {
	connected: Array<string>;
	conflicts: number;
	lastSync?: string;
};

export type SidebarData = {
	transfers: Array<Transfer>;
	following: Array<FollowedItem>;
	library: Array<LibraryItem>;
	sources: Array<SourceHealth>;
	sync: SyncPreview;
};

export const DEFAULT_NAV_IDS = {
	home: "home",
	search: "search",
	library: "library",
	downloads: "downloads",
	following: "following",
	sources: "sources",
	sync: "sync",
} as const;

export const EMPTY_SIDEBAR_DATA: SidebarData = {
	transfers: [],
	following: [],
	library: [],
	sources: [],
	sync: { connected: [], conflicts: 0 },
};
