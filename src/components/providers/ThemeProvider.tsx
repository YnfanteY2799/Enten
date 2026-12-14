import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { transitionPalette } from "@/components/ui/sidebar/utils/themeTransition.ts";
import { isEntenPalette, readAppPalette, writeAppPalette, type EntenPalette } from "@/utils/consts/palettes.ts";
import { applyAccessibilityPrefs, applyOledPref, fetchSettings, readUiPrefs, syncSettingsPatch, writeUiPrefs } from "@/utils/uiPrefs.ts";

import type { Theme, ThemeProviderProps, ThemeProviderState } from "@/types/index.ts";

const ThemeProviderContext = createContext<ThemeProviderState>({
	theme: "system",
	setTheme: () => null,
	palette: "shu",
	setPalette: () => null,
});

function isTheme(value: unknown): value is Theme {
	return value === "light" || value === "dark" || value === "system";
}

function readInitialTheme(fallback: Theme): Theme {
	const saved = readUiPrefs().base;
	return isTheme(saved) ? saved : fallback;
}

function applyThemeClass(theme: Theme, systemDark: boolean): void {
	const root = window.document.documentElement;
	const isDark = theme === "dark" || (theme === "system" && systemDark);
	root.classList.toggle("dark", isDark);
	root.classList.toggle("light", !isDark);
	root.dataset.theme = theme;
}

/**
 * Owns the app's base theme (`light` | `dark` | `system`) and palette (`html[data-palette]`).
 * Mirrors changes to `enten.ui` for FOUC-free first paint and syncs to Rust `settings.json`.
 *
 * @example
 * ```tsx
 * <ThemeProvider>
 *   <App />
 * </ThemeProvider>
 * ```
 */
export default function ThemeProvider({ children, defaultTheme = "system", ...rest }: ThemeProviderProps): ReactNode {
	// State
	const [theme, setThemeState] = useState<Theme>(() => readInitialTheme(defaultTheme));
	const [palette, setPaletteState] = useState<EntenPalette>(() => readAppPalette());

	// Memoized Functions
	const setTheme = useCallback((nextTheme: Theme): void => {
		writeUiPrefs({ base: nextTheme });
		syncSettingsPatch({ theme: { base: nextTheme } });
		setThemeState(nextTheme);
	}, []);

	const setPalette = useCallback((nextPalette: EntenPalette): void => {
		function apply(): void {
			writeAppPalette(nextPalette);
			setPaletteState(nextPalette);
		}
		// Every palette path (⌘K, Settings swatches) lands here, so they all share one transition.
		if (nextPalette === readAppPalette()) apply();
		else transitionPalette(apply);
		syncSettingsPatch({ theme: { palette: nextPalette } });
	}, []);

	// Memoized Constants
	const value = useMemo<ThemeProviderState>(() => ({ theme, setTheme, palette, setPalette }), [theme, setTheme, palette, setPalette]);

	// Effects
	useEffect(() => {
		const media = window.matchMedia("(prefers-color-scheme: dark)");
		applyThemeClass(theme, media.matches);
		if (theme !== "system") return;
		function onSystemChange(event: MediaQueryListEvent): void {
			applyThemeClass("system", event.matches);
		}
		media.addEventListener("change", onSystemChange);
		return (): void => media.removeEventListener("change", onSystemChange);
	}, [theme]);

	useEffect(() => {
		writeAppPalette(palette);
	}, [palette]);

	// Restore OLED + F36 accessibility from `enten.ui` (FOUC script already applied once).
	useEffect(() => {
		const prefs = readUiPrefs();
		applyOledPref(Boolean(prefs.oled));
		applyAccessibilityPrefs(prefs.accessibility ?? {});
	}, []);

	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled || !settings) return;
			if (isTheme(settings.theme.base)) {
				writeUiPrefs({ base: settings.theme.base });
				setThemeState(settings.theme.base);
			}
			if (isEntenPalette(settings.theme.palette)) {
				writeAppPalette(settings.theme.palette);
				setPaletteState(settings.theme.palette);
			}
		});
		return (): void => {
			cancelled = true;
		};
	}, []);

	return (
		<ThemeProviderContext.Provider {...rest} value={value}>
			{children}
		</ThemeProviderContext.Provider>
	);
}

export const useTheme = (): ThemeProviderState => {
	const context = useContext(ThemeProviderContext);
	if (context === undefined) throw new Error("useTheme must be used within a ThemeProvider");
	return context;
};
