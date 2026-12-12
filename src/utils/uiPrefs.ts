import { invoke } from "@tauri-apps/api/core";

import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { Hemisphere, Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Theme } from "@/types/index.ts";

export const UI_STORAGE_KEY = "enten.ui";

export type UiPrefs = {
	base?: Theme;
	palette?: EntenPalette;
	mode?: Mode;
	collapsed?: boolean;
	scene?: ScenePreference;
	hemisphere?: Hemisphere;
};

export type SettingsSnapshot = {
	mode: Mode;
	sidebar: "expanded" | "collapsed";
	theme: {
		base: Theme;
		palette: EntenPalette;
	};
};

function isTauriRuntime(): boolean {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function readUiPrefs(): UiPrefs {
	if (typeof localStorage === "undefined") return {};
	try {
		const raw = localStorage.getItem(UI_STORAGE_KEY);
		if (!raw) return {};
		return JSON.parse(raw) as UiPrefs;
	} catch {
		return {};
	}
}

export function writeUiPrefs(patch: UiPrefs): void {
	if (typeof localStorage === "undefined") return;
	try {
		const prev = readUiPrefs();
		localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ ...prev, ...patch }));
	} catch {
		/* ignore quota / private mode */
	}
}

export function syncSettingsPatch(patch: Record<string, unknown>): void {
	if (!isTauriRuntime()) return;
	void invoke("settings_set", { patch }).catch(() => {
		/* ignore when backend is unavailable */
	});
}

export async function fetchSettings(): Promise<SettingsSnapshot | null> {
	if (!isTauriRuntime()) return null;
	try {
		return await invoke<SettingsSnapshot>("settings_get");
	} catch {
		return null;
	}
}
