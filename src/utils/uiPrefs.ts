import { settingsGet, settingsSet, type SettingsSnapshot } from "@/api/Settings/index.ts";
import { MEDIA_QUERIES } from "@/components/ui/animated/overlay/shared/media-queries.ts";
import { isTauriRuntime } from "./functions/helpers.ts";

import type { ScenePreference } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { Hemisphere, Mode } from "@/types/common.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { LocalePreference } from "@/utils/i18n/types.ts";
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
	locale?: LocalePreference;
	/** Written once Setup is finished; Splash and Home read it. */
	setupDone?: boolean;
};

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

/** Same write as {@link syncSettingsPatch}, for callers that need to know when it has settled. Never rejects. */
export async function saveSettingsPatch(patch: Record<string, unknown>): Promise<void> {
	if (!isTauriRuntime()) return;
	try {
		await settingsSet(patch);
	} catch {
		/* ignore when backend is unavailable */
	}
}

export function syncSettingsPatch(patch: Record<string, unknown>): void {
	void saveSettingsPatch(patch);
}

/** The live mode from `html[data-mode]`, else the saved one. */
export function readMode(): Mode {
	if (typeof document !== "undefined") {
		const live = document.documentElement.dataset.mode;
		if (live === "manga" || live === "anime") return live;
	}
	return readUiPrefs().mode === "manga" ? "manga" : "anime";
}

export function writeMode(mode: Mode): void {
	if (typeof document !== "undefined") document.documentElement.dataset.mode = mode;
	writeUiPrefs({ mode });
	syncSettingsPatch({ mode });
}

export function clampTextScale(value: number | undefined): number {
	if (value === undefined || Number.isNaN(value)) return 1;
	return Math.min(1.6, Math.max(0.85, value));
}

/** Whether this base theme draws dark right now. In a component, `useResolvedDark` also follows the system. */
export function resolvesDark(theme: Theme): boolean {
	return theme === "dark" || (theme === "system" && window.matchMedia(MEDIA_QUERIES.PREFERS_DARK).matches);
}

/** Puts the base theme on `<html>`: class `dark` or `light`, and `data-theme`. */
export function applyThemeClass(theme: Theme, dark: boolean): void {
	const root = document.documentElement;
	root.classList.toggle("dark", dark);
	root.classList.toggle("light", !dark);
	root.dataset.theme = theme;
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
		return await settingsGet();
	} catch {
		return null;
	}
}

/**
 * UI gate for Splash / Home. `enten.ui.setupDone` is the source of truth so
 * Splash and HomeRoute never disagree (Tauri-only true + local false used to loop).
 */
export function readSetupDone(): boolean {
	return readUiPrefs().setupDone === true;
}

/** Persist to `enten.ui` and Rust settings together. */
export function writeSetupDone(done: boolean): void {
	writeUiPrefs({ setupDone: done });
	syncSettingsPatch({ setupDone: done });
}

/**
 * If localStorage never recorded `setupDone`, copy it from Tauri once.
 * An explicit local `false` (dev reset) wins and is also pushed to settings.
 */
export async function hydrateSetupDone(): Promise<void> {
	const bag = readUiPrefs();
	const hasLocal = "setupDone" in bag;

	try {
		const settings = await settingsGet();
		if (!hasLocal) {
			writeSetupDone(settings.setupDone === true);
			return;
		}
		if (bag.setupDone === false && settings.setupDone === true) {
			// Dev reset: keep local false and realign the backend so Splash/Home stay in sync.
			syncSettingsPatch({ setupDone: false });
		}
	} catch {
		/* browser / no backend — localStorage alone is fine */
	}
}

/** Next route after Splash: Home only when setup is finished. */
export async function resolvePostSplashRoute(): Promise<"/Setup" | "/"> {
	await hydrateSetupDone();
	return readSetupDone() ? "/" : "/Setup";
}

// Re-Exports
export type { SettingsSnapshot };
