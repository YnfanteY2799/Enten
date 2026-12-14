import { invoke } from "@tauri-apps/api/core";

import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { Hemisphere, Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Theme } from "@/types/index.ts";

export const UI_STORAGE_KEY = "enten.ui";

export type AccessibilityPrefs = {
	textScale?: number;
	strongFocus?: boolean;
	reduceTransparency?: boolean;
	contrast?: "system" | "normal" | "high";
};

export type UiPrefs = {
	base?: Theme;
	mode?: Mode;
	collapsed?: boolean;
	palette?: EntenPalette;
	scene?: ScenePreference;
	hemisphere?: Hemisphere;
	/** F69 — class `oled` on `<html>` when the base resolves dark. */
	oled?: boolean;
	accessibility?: AccessibilityPrefs;
	/** Sidebar parents whose child rows are open. */
	navOpen?: Array<string>;
};

export type SafetyLevel = "strict" | "balanced" | "off";

export type SafetyPrefs = { level: SafetyLevel; scanEnabled: boolean };

export type SettingsSnapshot = {
	mode: Mode;
	safety?: SafetyPrefs;
	sidebar: "expanded" | "collapsed";
	theme: { base: Theme; palette: EntenPalette };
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

function clampTextScale(value: number | undefined): number {
	if (value === undefined || Number.isNaN(value)) return 1;
	return Math.min(1.6, Math.max(0.85, value));
}

/** F69 — class `oled` on `<html>` (only paints with a dark base). */
export function applyOledPref(on: boolean): void {
	if (typeof document === "undefined") return;
	document.documentElement.classList.toggle("oled", on);
}

/**
 * F36 shell dials: root font size, `data-contrast`, `.strong-focus`, `.reduce-transparency`.
 * CSS in `app.css` reacts to these; call from FOUC restore and Appearance.
 */
export function applyAccessibilityPrefs(prefs: AccessibilityPrefs = {}): void {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	root.style.fontSize = `${String(clampTextScale(prefs.textScale) * 100)}%`;
	root.dataset.contrast = prefs.contrast ?? "system";
	root.classList.toggle("strong-focus", Boolean(prefs.strongFocus));
	root.classList.toggle("reduce-transparency", Boolean(prefs.reduceTransparency));
}

export async function fetchSettings(): Promise<SettingsSnapshot | null> {
	if (!isTauriRuntime()) return null;
	try {
		return await invoke<SettingsSnapshot>("settings_get");
	} catch {
		return null;
	}
}
