import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Theme } from "@/types/index.ts";

export type SafetyLevel = "strict" | "balanced" | "off";

export type SafetyPrefs = { level: SafetyLevel; scanEnabled: boolean };

export type SettingsFolders = { anime: string; manga: string };

export type SettingsSnapshot = {
	mode: Mode;
	safety?: SafetyPrefs;
	sidebar: "expanded" | "collapsed";
	theme: { base: Theme; palette: EntenPalette };
	setupDone?: boolean;
	folders?: SettingsFolders;
};

export function settingsGet(): Promise<SettingsSnapshot> {
	return invoke<SettingsSnapshot>("settings_get");
}

export function settingsSet(patch: Record<string, unknown>): Promise<void> {
	return invoke("settings_set", { patch });
}
