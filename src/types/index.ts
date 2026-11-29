import type { EntenPalette } from "@/utils/consts/palettes.ts";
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
export type ThemeProviderState = {
	theme: Theme;
	palette: EntenPalette;
	setTheme: (theme: Theme) => void;
	setPalette: (palette: EntenPalette) => void;
};

export type CommonFormStates = "idle" | "loading" | "success" | "error";
