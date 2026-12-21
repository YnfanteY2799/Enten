import type { ScenePreference } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { SidebarData, SidebarItemDef } from "@/types/nav.ts";
import type { Hemisphere, Mode, EntranceProp } from "@/types/common.ts";
import type { ThemeOrigin } from "@/utils/functions/themeTransition.ts";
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
	activeId: string;
	/** Active child row id when the route matches one; `activeId` is then its parent. */
	activeChildId?: string;
	/** Parents whose child rows are open in the expanded sidebar. */
	openIds?: ReadonlyArray<string>;
	/** Chevron and arrow keys open or close a parent's child rows. Without it, groups stay closed. */
	onOpenChange?: (id: string, open: boolean) => void;
	data?: SidebarData;

	/**
	 * Scene preference. `"auto"` shows the active app palette's own scene
	 * (every palette has one), except on festival dates (Halloween, Christmas, New Year, Tanabata).
	 * `"theme"` keeps the palette's scene on those dates too.
	 * Theme and calendar scene ids can also be set manually. `"off"` unmounts the canvas.
	 * Default `"auto"`.
	 */
	scene?: ScenePreference;

	hemisphere?: Hemisphere;
	theme?: "light" | "dark";
	onOpenPalette?: () => void;
	items: Array<SidebarItemDef>;
	onModeChange: (mode: Mode) => void;
	onCollapsedChange: (collapsed: boolean) => void;
	/** The footer toggle: the theme to switch to, and the toggle's centre so the change can grow from it. */
	onThemeChange?: (theme: "light" | "dark", origin?: ThemeOrigin) => void;
	/**
	 * First-mount / in-view entrance preset. `"auto"` picks a preset from the
	 * active app palette. Named presets: `"subtle"`, `"ink"`, `"shoji"`,
	 * `"sakura-scatter"` (alias `"scene"`), `"katana"`, `"goo"`, `"neon"`.
	 * `"none"` skips it. Plays once; will not replay on collapse, mode, theme, or route changes.
	 * Default `"auto"`.
	 */
	entrance?: EntranceProp;
	/**
	 * Decimal hour (0–24) override for city building lights. When omitted,
	 * the scene uses the local clock and re-checks every minute.
	 */
	hour?: number | null;
};

export type SidebarItemProps = {
	onKeyDown: (e: KeyboardEvent<HTMLAnchorElement>) => void;
	itemRef?: Ref<HTMLAnchorElement>;
	onCloseFlyout: () => void;
	onOpenFlyout: () => void;
	item: SidebarItemDef;
	enterIndex?: number;
	onFocus: () => void;
	collapsed: boolean;
	tabIndex?: number;
	active: boolean;
	/** Smaller expanded row for the `more` group and Connections. The rail tile stays 40px. */
	dense?: boolean;
	/** Leave room on the right for the child-group chevron. */
	trailing?: boolean;
};

type NavBadgeTone = "count" | "warn" | "dot";

export type NavBadgeProps = {
	/** Stagger slot from the parent nav row, used only during the sidebar entrance. */
	enterIndex?: number;
	tone?: NavBadgeTone;
	/** Sit in the row's flow (child rows) instead of on the icon's top-right corner. */
	inline?: boolean;
	n: number;
};
