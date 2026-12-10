import type { ScenePreference } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { Hemisphere, Mode, SidebarData, SidebarItemDef } from "./utils.ts";
import type { EntranceProp } from "./entrance.ts";
import type { Ref, KeyboardEvent } from "react";

export type FlyoutState = null | {
	item: SidebarItemDef;
	/** Unique per open so a quick re-hover remounts a fresh flyout. */
	generation: number;

	/** Icon-center in viewport coords — the droplet buds from here. */
	originX: number;

	originY: number;
	left: number;
	top: number;
};

export type SidebarProps = {
	mode: Mode;
	/** Calendar date used when `scene` is `"auto"`. Defaults to now. */
	date?: Date;
	activeId: string;
	collapsed: boolean;

	/** When false, the canvas is not mounted. Overridden by `scene="off"`. Default true. */
	seasonal?: boolean;
	data?: SidebarData;

	/**
	 * Scene preference. `"auto"` follows the active app palette when it has a
	 * matching scene (Jazz / Tokyo family), otherwise the calendar (festivals over seasons).
	 * Theme and calendar scene ids can also be set manually. `"off"` unmounts the canvas.
	 * Default `"auto"`.
	 */
	scene?: ScenePreference;

	hemisphere?: Hemisphere;
	theme?: "light" | "dark";
	onOpenPalette?: () => void;
	items: Array<SidebarItemDef>;
	onNavigate: (id: string) => void;
	onModeChange: (mode: Mode) => void;
	onCollapsedChange: (collapsed: boolean) => void;
	onThemeChange?: (theme: "light" | "dark") => void;
	/** Force the rail (Reader). Does not write the saved preference. */
	forceCollapsed?: boolean;
	/** Open this item's flyout (collapsed rail only). Useful for tests and screenshots. */
	openFlyoutId?: string | null;
	/**
	 * First-mount / in-view entrance preset. `"auto"` picks a preset from the
	 * active app palette. Named presets: `"subtle"`, `"ink"`, `"shoji"`,
	 * `"sakura-scatter"` (alias `"scene"`), `"katana"`, `"goo"`, `"neon"`.
	 * `"none"` skips it. Plays once; will not replay on collapse, mode, theme, or route changes.
	 * Default `"auto"`.
	 */
	entrance?: EntranceProp;
	/** When false, same as `entrance="none"`. Default true. */
	animateOnMount?: boolean;
	/**
	 * Decimal hour (0–24) override for city building lights. When omitted,
	 * the scene uses the local clock and re-checks every minute.
	 */
	hour?: number | null;
	/** When false, the parent (AppLayout) owns ⌘/Ctrl+B. Default true. */
	handleCollapseShortcut?: boolean;
	/** When set, overrides the internal collapse motion (used by AppLayout for ⌘B). */
	collapseMotion?: "animate" | "instant";
	className?: string;
};

export type SidebarItemProps = {
	onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
	buttonRef?: Ref<HTMLButtonElement>;
	onCloseFlyout: () => void;
	onOpenFlyout: () => void;
	item: SidebarItemDef;
	onSelect: () => void;
	enterIndex?: number;
	onFocus: () => void;
	collapsed: boolean;
	tabIndex?: number;
	active: boolean;
	/** Smaller expanded row for the `more` group and Connections. The rail tile stays 40px. */
	dense?: boolean;
};

export type NavBadgeTone = "count" | "warn" | "dot";

export type NavBadgeProps = {
	/** Stagger slot from the parent nav row, used only during the sidebar entrance. */
	enterIndex?: number;
	tone?: NavBadgeTone;
	n: number;
};
