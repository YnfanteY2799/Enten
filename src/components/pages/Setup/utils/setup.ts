import { MOTION_DURATION, MOTION_EASE_EXIT, MOTION_EASE_OUT, REDUCED_FADE_ENTER, REDUCED_FADE_EXIT } from "@/components/ui/animated/shared/motion-presets.ts";
import { syncSettingsPatch, UI_STORAGE_KEY } from "@/utils/uiPrefs.ts";
import { invoke } from "@tauri-apps/api/core";

import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Theme } from "@/types/index.ts";
import type { Variants } from "motion/react";

/** Nine F16 / F159 steps (Welcome → Ready). */
export const SETUP_STEP_COUNT = 9;
export const SETUP_LAST_STEP = SETUP_STEP_COUNT - 1;

/** Folders step index — Browse + draft live here. */
export const SETUP_FOLDERS_STEP = 2;

/** Look step index — base + palette. */
export const SETUP_LOOK_STEP = 3;

/** Lock step index — optional PIN (F90). */
export const SETUP_LOCK_STEP = 4;

/** Sources step index — optional (F16). */
export const SETUP_SOURCES_STEP = 5;

/** Watching & safety step index (F159). */
export const SETUP_WATCHING_STEP = 6;

/** Your screens step index (F159). */
export const SETUP_SCREENS_STEP = 7;

/** Ready / All set step index (F16 / F159). */
export const SETUP_READY_STEP = 8;

export type SetupFolders = { anime: string; manga: string };

export type SetupLook = { base: Theme; palette: EntenPalette; oled?: boolean };

/** Lock *choice* only — the PIN digits never land in sessionStorage. */
export type SetupLockMethod = "none" | "pin";

export type SetupSourcesChoice = "repo" | "feed" | "mihon" | "skip";

export type SetupStreamSafety = "strict" | "balanced";

export type SetupPartyNetwork = "lan" | "internet" | "both";

/** Schema defaults for Watching & safety — Continue with no edits keeps these. */
export type SetupWatching = {
	streamWhileDownloading: boolean;
	streamSafety: SetupStreamSafety;
	scanEnabled: boolean;
	partyEnabled: boolean;
	partyNetwork: SetupPartyNetwork;
};

export const SETUP_WATCHING_DEFAULTS: SetupWatching = {
	streamWhileDownloading: true,
	streamSafety: "strict",
	scanEnabled: true,
	partyEnabled: true,
	partyNetwork: "lan",
};

export type SetupBlurLevel = "small" | "medium" | "high";

export type SetupLibraryView = "grid" | "list" | "compact";

export type SetupCardStyle = "poster" | "spine" | "banner" | "info" | "minimal";

export type SetupFollowingView = "upcoming" | "week" | "month";

/** Schema defaults for Your screens — Continue with no edits keeps these. */
export type SetupScreens = {
	blurLevel: SetupBlurLevel;
	libraryView: SetupLibraryView;
	/** Card style for the active mode; the other mode keeps its schema default. */
	cardStyle: SetupCardStyle;
	followingView: SetupFollowingView;
	syncAniList: boolean;
};

export const SETUP_SCREENS_DEFAULTS: SetupScreens = {
	blurLevel: "high",
	libraryView: "grid",
	cardStyle: "poster",
	followingView: "upcoming",
	syncAniList: true,
};

/** Parse `?src=` from Welcome "Import my list" (and future deep links). */
export function parseSourcesChoice(raw: string | null): SetupSourcesChoice | undefined {
	if (raw === "repo" || raw === "feed" || raw === "mihon" || raw === "skip") return raw;
	return undefined;
}

export type SetupDraft = {
	folders?: SetupFolders;
	/** Defaults from `settings_get` / first paint — used when a field is left empty. */
	folderDefaults?: SetupFolders;
	look?: SetupLook;
	lockMethod?: SetupLockMethod;
	sourcesChoice?: SetupSourcesChoice;
	/** One-line summary for the Ready step. */
	sourcesSummary?: string;
	watching?: SetupWatching;
	screens?: SetupScreens;
};

const DRAFT_KEY = "enten.setup.draft";

/** Opaque-origin / private mode fallback when sessionStorage throws. */
let memoryDraft: SetupDraft = {};

/** Confirmed Setup PIN — memory only until Finish → `lock_set_pin`. */
let setupPinMemory: string | null = null;

export function getSetupPinMemory(): string | null {
	return setupPinMemory;
}

export function setSetupPinMemory(pin: string | null): void {
	setupPinMemory = pin;
}

export function parseSetupStep(raw: string | null): number {
	if (raw === null || raw === "") return 0;
	const value = Number.parseInt(raw, 10);
	if (Number.isNaN(value)) return 0;
	return Math.min(SETUP_LAST_STEP, Math.max(0, value));
}

function readUiBag(): Record<string, unknown> {
	if (typeof localStorage === "undefined") return {};
	try {
		const raw = localStorage.getItem(UI_STORAGE_KEY);
		if (!raw) return {};
		return JSON.parse(raw) as Record<string, unknown>;
	} catch {
		return {};
	}
}

/**
 * UI gate for Splash / Home. `enten.ui.setupDone` is the source of truth so
 * Splash and HomeRoute never disagree (Tauri-only true + local false used to loop).
 */
export function readSetupDone(): boolean {
	return readUiBag().setupDone === true;
}

/** Persist to `enten.ui` and Rust settings together. */
export function writeSetupDone(done: boolean): void {
	if (typeof localStorage !== "undefined") {
		try {
			localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ ...readUiBag(), setupDone: done }));
		} catch {
			/* ignore quota / private mode */
		}
	}
	syncSettingsPatch({ setupDone: done });
}

/**
 * If localStorage never recorded `setupDone`, copy it from Tauri once.
 * An explicit local `false` (dev reset) wins and is also pushed to settings.
 */
export async function hydrateSetupDone(): Promise<void> {
	const bag = readUiBag();
	const hasLocal = "setupDone" in bag;

	try {
		const settings = await invoke<{ setupDone?: boolean }>("settings_get");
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

export function readSetupDraft(): SetupDraft {
	if (typeof sessionStorage !== "undefined") {
		try {
			const raw = sessionStorage.getItem(DRAFT_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as SetupDraft;
				memoryDraft = parsed;
				return parsed;
			}
		} catch {
			/* opaque origin — memory only */
		}
	}
	return { ...memoryDraft };
}

export function writeSetupDraft(patch: SetupDraft): void {
	const next: SetupDraft = { ...readSetupDraft(), ...patch };
	memoryDraft = next;
	if (typeof sessionStorage === "undefined") return;
	try {
		sessionStorage.setItem(DRAFT_KEY, JSON.stringify(next));
	} catch {
		/* memory only */
	}
}

export function clearSetupDraft(): void {
	memoryDraft = {};
	setupPinMemory = null;
	if (typeof sessionStorage === "undefined") return;
	try {
		sessionStorage.removeItem(DRAFT_KEY);
	} catch {
		/* ignore */
	}
}

/** Empty fields fall back to the captured defaults, then persist. */
export function commitSetupFolders(): SetupFolders | null {
	const draft = readSetupDraft();
	const defaults = draft.folderDefaults;
	if (!defaults) return null;
	const folders: SetupFolders = {
		anime: draft.folders?.anime.trim() || defaults.anime,
		manga: draft.folders?.manga.trim() || defaults.manga,
	};
	writeSetupDraft({ folders });
	syncSettingsPatch({ folders });
	return folders;
}

/**
 * Last-mile Setup writes before Home. Folders fill empty paths; PIN goes to
 * `lock_set_pin` when that command exists (M06b Rust lock).
 *
 * ponytail: lock_set_pin is not in the binary yet — invoke fails closed and Setup still finishes.
 */
export async function commitSetupFinish(): Promise<void> {
	commitSetupFolders();
	const draft = readSetupDraft();
	const pin = getSetupPinMemory();
	if (draft.lockMethod === "pin" && pin) {
		try {
			await invoke("lock_set_pin", { pin });
		} catch {
			/* lock module lands with the rest of M06b */
		}
	}
	writeSetupDone(true);
	clearSetupDraft();
}

/** Translate + opacity only — no blur / scale / shadow (D-46 / D-54). */
export const SETUP_STEP_VARIANTS: Variants = {
	enter: (direction: number) => ({ opacity: 0, y: direction * 10 }),
	center: {
		y: 0,
		opacity: 1,
		transition: { duration: MOTION_DURATION.enterSoft, ease: MOTION_EASE_OUT },
	},
	exit: (direction: number) => ({
		opacity: 0,
		y: direction * -8,
		transition: { duration: MOTION_DURATION.exit, ease: MOTION_EASE_EXIT },
	}),
};

export const SETUP_STEP_REDUCED: Variants = {
	enter: { opacity: 0 },
	exit: { opacity: 0, transition: REDUCED_FADE_EXIT },
	center: { opacity: 1, transition: REDUCED_FADE_ENTER },
};
