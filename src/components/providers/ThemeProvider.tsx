import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";

import type { Theme, ThemeProviderProps, ThemeProviderState } from "@/types";

const ThemeProviderContext = createContext<ThemeProviderState>({ theme: "system", setTheme: () => null });

export default function ThemeProvider(props: ThemeProviderProps): ReactNode {
	// Props
	const { children, defaultTheme = "system", storageKey = "appTheme", ...rest } = props;

	// State
	const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(storageKey) as Theme) || defaultTheme);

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

	// Memoized Constants
	const value = useMemo<ThemeProviderState>(
		() => ({
			theme,
			setTheme: (nextTheme: Theme): void => {
				localStorage.setItem(storageKey, nextTheme);
				setTheme(nextTheme);
			},
		}),
		[theme, storageKey],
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
