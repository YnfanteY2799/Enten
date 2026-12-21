import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { EntranceProp, Hemisphere, Mode } from "@/types/common.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { NavItemDef } from "@/types/nav.ts";
import type { Theme } from "@/types/index.ts";
import type { RefObject } from "react";

/**
 * The shell state `MainAppProvider` publishes and `useLayout` reads.
 * Whether the sidebar is open is not here: read `useSidebarStore`, so a toggle does not re-render every page.
 */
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
	theme: Theme;
	mode: Mode;
	/** The app nav from `pages/index.tsx`, as declared (badges unresolved). */
	nav: ReadonlyArray<NavItemDef>;
};
