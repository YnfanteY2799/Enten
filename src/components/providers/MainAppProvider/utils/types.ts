import type { Hemisphere, Mode, SidebarData, SidebarItemDef } from "@/components/ui/sidebar/utils/types.ts";
import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { EntranceProp } from "@/components/ui/sidebar/utils//entrance.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { ReactNode, RefObject } from "react";
import type { Theme } from "@/types/index.ts";

export type LayoutState = {
	collapsed: boolean;
	setCollapsed: (collapsed: boolean) => void;
	toggleCollapsed: (source?: "pointer" | "keyboard") => void;
	scene: ScenePreference;
	setScene: (scene: ScenePreference) => void;
	hemisphere: Hemisphere;
	setHemisphere: (hemisphere: Hemisphere) => void;
	palette: EntenPalette;
	setPalette: (palette: EntenPalette) => void;
	theme: Theme;
	setTheme: (theme: Theme) => void;
	mode: Mode;
	setMode: (mode: Mode) => void;
	/** Decimal hour override for city lights. `null` follows the local clock. */
	hour: number | null;
	setHour: (hour: number | null) => void;
	entrance: EntranceProp;
	setEntrance: (entrance: EntranceProp) => void;
	mainRef: RefObject<HTMLElement | null>;
};

export type AppLayoutProps = {
	/** Page content. If omitted and the layout is mounted as a route, `<Outlet />` is used. */
	children?: ReactNode;
	items?: Array<SidebarItemDef>;
	activeId?: string;
	onNavigate?: (id: string) => void;
	data?: SidebarData;
	onOpenPalette?: () => void;
	entrance?: EntranceProp;
	scene?: ScenePreference;
	forceCollapsed?: boolean;
	/** Decimal hour override for city lights. `null` follows the clock. */
	hour?: number | null;
	date?: Date;
	hemisphere?: Hemisphere;
	className?: string;
};
