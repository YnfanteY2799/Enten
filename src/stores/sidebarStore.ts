import { readUiPrefs, syncSettingsPatch, writeUiPrefs } from "@/utils/uiPrefs.ts";
import { create } from "zustand";

import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { Hemisphere } from "@/components/ui/sidebar/utils/utils.ts";

export type SidebarUiState = {
	collapsed: boolean;
	/** Decimal hour override for city lights. `null` follows the local clock. */
	hour: number | null;
	scene: ScenePreference;
	hemisphere: Hemisphere;
	setHour: (hour: number | null) => void;
	setCollapsed: (collapsed: boolean) => void;
	setScene: (scene: ScenePreference) => void;
	setHemisphere: (hemisphere: Hemisphere) => void;
	/** Nav parents whose child rows are open. */
	navOpen: Array<string>;
	setNavOpen: (id: string, open: boolean) => void;
};

/** Shared UI state. Collapsed / scene / hemisphere / open nav groups persist in `enten.ui` and sync sidebar to `settings.json`. */
export const useSidebarStore = create<SidebarUiState>((set, get) => {
	const saved = readUiPrefs();
	return {
		scene: saved.scene ?? "auto",
		collapsed: saved.collapsed === true,
		hemisphere: saved.hemisphere === "south" ? "south" : "north",
		hour: null,
		navOpen: Array.isArray(saved.navOpen) ? saved.navOpen.filter((id): id is string => typeof id === "string") : [],
		setCollapsed: (collapsed: boolean): void => {
			writeUiPrefs({ collapsed });
			syncSettingsPatch({ sidebar: collapsed ? "collapsed" : "expanded" });
			set({ collapsed });
		},
		setScene: (scene: ScenePreference): void => {
			writeUiPrefs({ scene });
			set({ scene });
		},
		setHemisphere: (hemisphere: Hemisphere): void => {
			writeUiPrefs({ hemisphere });
			set({ hemisphere });
		},
		setHour: (hour: number | null): void => set({ hour }),
		setNavOpen: (id: string, open: boolean): void => {
			const current = get().navOpen;
			if (current.includes(id) === open) return;
			const navOpen = open ? [...current, id] : current.filter((entry) => entry !== id);
			writeUiPrefs({ navOpen });
			set({ navOpen });
		},
	};
});
