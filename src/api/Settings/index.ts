import { invoke } from "@tauri-apps/api/core";

import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { SafetyLevel } from "@/api/Safety/index.ts";
import type { Mode } from "@/types/common.ts";
import type { Theme } from "@/types/index.ts";

export type SafetyPrefs = { level: SafetyLevel; scanEnabled: boolean; markOfTheWeb: boolean; hashList: boolean };
export type SettingsFolders = { anime: string; manga: string };

export type SettingsSnapshot = {
	mode: Mode;
	setupDone?: boolean;
	safety?: SafetyPrefs;
	folders?: SettingsFolders;
	sidebar: "expanded" | "collapsed";
	theme: { base: Theme; palette: EntenPalette };
};

export function settingsGet(): Promise<SettingsSnapshot> {
	return invoke<SettingsSnapshot>("settings_get");
}

export function settingsSet(patch: Record<string, unknown>): Promise<void> {
	return invoke("settings_set", { patch });
}
