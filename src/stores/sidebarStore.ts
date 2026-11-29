import { create } from "zustand";

import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types";
import type { Hemisphere } from "@/components/ui/sidebar/utils/types";

const UI_KEY = "enten.ui";

type UiSlice = { collapsed?: boolean; scene?: ScenePreference; hemisphere?: Hemisphere };

function readUi(): UiSlice {
	if (typeof localStorage === "undefined") return {};

	try {
		const raw = localStorage.getItem(UI_KEY);

		if (!raw) return {};

		return JSON.parse(raw) as UiSlice;
	} catch {
		return {};
	}
}

function writeUi(patch: UiSlice): void {
	if (typeof localStorage === "undefined") return;

	try {
		const prev = readUi();
		localStorage.setItem(UI_KEY, JSON.stringify({ ...prev, ...patch }));
		/* ignore quota / private mode */
	} catch {}
}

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
};

/** Shared UI state. Collapsed / scene / hemisphere persist in `enten.ui`. */
export const useSidebarStore = create<SidebarUiState>((set) => {
	const saved = readUi();
	return {
		scene: saved.scene ?? "auto",
		collapsed: saved.collapsed === true,
		hemisphere: saved.hemisphere === "south" ? "south" : "north",
		hour: null,
		setCollapsed: (collapsed: boolean): void => {
			writeUi({ collapsed });
			set({ collapsed });
		},
		setScene: (scene: ScenePreference): void => {
			writeUi({ scene });
			set({ scene });
		},
		setHemisphere: (hemisphere: Hemisphere): void => {
			writeUi({ hemisphere });
			set({ hemisphere });
		},
		setHour: (hour: number | null): void => set({ hour }),
	};
});
