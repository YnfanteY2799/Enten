import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { Hemisphere, Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { EntranceProp } from "@/components/ui/sidebar/utils/entrance.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { ReactNode, RefObject } from "react";
import type { Theme } from "@/types";

export type LayoutState = {
	toggleCollapsed: (source?: "pointer" | "keyboard") => void;
	setHemisphere: (hemisphere: Hemisphere) => void;
	setEntrance: (entrance: EntranceProp) => void;
	setPalette: (palette: EntenPalette) => void;
	setCollapsed: (collapsed: boolean) => void;
	setScene: (scene: ScenePreference) => void;
	setHour: (hour: number | null) => void;
	mainRef: RefObject<HTMLElement | null>;
	setTheme: (theme: Theme) => void;
	setMode: (mode: Mode) => void;
	entrance: EntranceProp;
	scene: ScenePreference;
	hemisphere: Hemisphere;
	palette: EntenPalette;
	/** Decimal hour override for city lights. `null` follows the local clock. */
	hour: number | null;
	collapsed: boolean;
	theme: Theme;
	mode: Mode;
};

/** Page content. If omitted and the layout is mounted as a route, `<PageTransition />` wraps the outlet. */
export type AppLayoutProps = { children?: ReactNode };

export type CollapseMotion = "animate" | "instant";

export type LayoutSidebarProps = {
	inRouter: boolean;
	collapseMotion: CollapseMotion;
	setMotionMode: (mode: CollapseMotion) => void;
};

export type ShellSidebarProps = {
	activeId: string;
	collapseMotion: CollapseMotion;
	onNavigate: (id: string) => void;
	setMotionMode: (mode: CollapseMotion) => void;
};

declare global {
	interface Window {
		/** Debug handle for the current layout state, published by `MainAppProvider`. */
		__entenLayout?: LayoutState;
	}
}
