import { readAppPalette, writeAppPalette, type EntenPalette } from "@/utils/consts/palettes.ts";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";

import type { Theme, ThemeProviderProps, ThemeProviderState } from "@/types/index.ts";

const ThemeProviderContext = createContext<ThemeProviderState>({
	theme: "system",
	setTheme: () => null,
	palette: "shu",
	setPalette: () => null,
});

export default function ThemeProvider(props: ThemeProviderProps): ReactNode {
	// Props
	const { children, defaultTheme = "system", storageKey = "appTheme", ...rest } = props;

	// State
	const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(storageKey) as Theme) || defaultTheme);
	const [palette, setPaletteState] = useState<EntenPalette>(() => readAppPalette());

	useEffect(() => {
		const root = window.document.documentElement;
		root.classList.remove("light", "dark");
		if (theme === "system") {
			root.classList.add(window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
			return;
		}
		root.classList.add(theme);
		root.dataset.theme = theme;
	}, [theme]);

	useEffect(() => {
		writeAppPalette(palette);
	}, [palette]);

	// Memoized Constants
	const value = useMemo<ThemeProviderState>(
		() => ({
			theme,
			setTheme: (nextTheme: Theme): void => {
				localStorage.setItem(storageKey, nextTheme);
				setTheme(nextTheme);
			},
			palette,
			setPalette: (next: EntenPalette): void => {
				setPaletteState(next);
			},
		}),
		[theme, storageKey, palette],
	);

	return (
		<ThemeProviderContext.Provider {...rest} value={value}>
			{children}
		</ThemeProviderContext.Provider>
	);
}

export const useTheme = () => {
	const context = useContext(ThemeProviderContext);
	if (context === undefined) throw new Error("useTheme must be used within a ThemeProvider");
	return context;
};
