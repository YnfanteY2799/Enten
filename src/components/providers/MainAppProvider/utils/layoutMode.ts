import { readUiPrefs, syncSettingsPatch, UI_STORAGE_KEY, writeUiPrefs } from "@/utils/uiPrefs.ts";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

export const UI_KEY = UI_STORAGE_KEY;

/** Window event that opens the shell command palette. Single source of truth for its name. */
export const OPEN_PALETTE_EVENT = "enten:palette";

export function openCommandPalette(): void {
	if (typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent(OPEN_PALETTE_EVENT));
}

export function idFromPath(pathname: string): string {
	const part = pathname.replace(/^\//, "").split("/")[0];
	if (!part || part.length === 0) return "home";
	return part.toLowerCase();
}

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
