import type { ReactNode } from "react";

export interface CommonComponentProps {
	children?: ReactNode;
}

export interface ThemeProviderProps {
	storageKey?: string;
	children: ReactNode;
	defaultTheme?: Theme;
}

/** Default Handled Theme Type */
export type Theme = "dark" | "light" | "system";

/** Type Provider State */
export type ThemeProviderState = { setTheme: (theme: Theme) => void; theme: Theme };

export type CommonFormStates = "idle" | "loading" | "success" | "error";
