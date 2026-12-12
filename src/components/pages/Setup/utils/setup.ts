import { MOTION_DURATION, MOTION_EASE_EXIT, MOTION_EASE_OUT, REDUCED_FADE_ENTER, REDUCED_FADE_EXIT } from "@/components/ui/animated/shared/motion-presets.ts";
import { syncSettingsPatch, UI_STORAGE_KEY } from "@/utils/uiPrefs.ts";
import { invoke } from "@tauri-apps/api/core";

import type { Variants } from "motion/react";

/** Six F16 steps — bodies stay stubs until each step is built. */
export const SETUP_STEP_COUNT = 6;
export const SETUP_LAST_STEP = SETUP_STEP_COUNT - 1;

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

/** Blur panel swap — no scale, so card height measure stays honest. */
export const SETUP_STEP_VARIANTS: Variants = {
	enter: (direction: number) => ({
		opacity: 0,
		y: direction * 10,
		filter: "blur(8px)",
	}),
	center: {
		opacity: 1,
		y: 0,
		filter: "blur(0px)",
		transition: { duration: MOTION_DURATION.enterSoft, ease: MOTION_EASE_OUT },
	},
	exit: (direction: number) => ({
		opacity: 0,
		y: direction * -8,
		filter: "blur(6px)",
		transition: { duration: MOTION_DURATION.exit, ease: MOTION_EASE_EXIT },
	}),
};

export const SETUP_STEP_REDUCED: Variants = {
	enter: { opacity: 0 },
	center: { opacity: 1, transition: REDUCED_FADE_ENTER },
	exit: { opacity: 0, transition: REDUCED_FADE_EXIT },
};
