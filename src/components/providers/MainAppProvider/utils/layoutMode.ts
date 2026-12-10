import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

export const UI_KEY = "enten.ui";

/** Window event that opens the shell command palette. Single source of truth for its name. */
export const OPEN_PALETTE_EVENT = "enten:palette";

export function openCommandPalette(): void {
	if (typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent(OPEN_PALETTE_EVENT));
}

export function idFromPath(pathname: string): string {
	const part = pathname.replace(/^\//, "").split("/")[0];
	return part && part.length > 0 ? part : "home";
}

export function readMode(): Mode {
	if (typeof document !== "undefined") {
		const live = document.documentElement.dataset.mode;
		if (live === "manga" || live === "anime") return live;
	}
	if (typeof localStorage === "undefined") return "anime";
	try {
		const raw = localStorage.getItem(UI_KEY);
		if (!raw) return "anime";
		const parsed = JSON.parse(raw) as { mode?: string };
		return parsed.mode === "manga" ? "manga" : "anime";
	} catch {
		return "anime";
	}
}

export function writeMode(mode: Mode): void {
	if (typeof document !== "undefined") document.documentElement.dataset.mode = mode;
	if (typeof localStorage === "undefined") return;
	try {
		const raw = localStorage.getItem(UI_KEY);
		const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
		localStorage.setItem(UI_KEY, JSON.stringify({ ...prev, mode }));
	} catch {
		/* ignore */
	}
}
