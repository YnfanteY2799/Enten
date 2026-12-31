import type { SidebarData } from "@/types/nav.ts";

// Consts

export const EMPTY_SIDEBAR_DATA: SidebarData = { sync: { connected: [], conflicts: 0 }, transfers: [], following: [], library: [], sources: [], unsorted: 0 };

/** Apple platforms use ⌘ for the shortcut modifier; everything else uses Ctrl. */
// ponytail: a platform sniff is enough for a tooltip hint, and it matches the RC-12 prototype.
const APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

// Functions

/**
 * Tooltip text for a ⌘/Ctrl shortcut: `⌘B` on Apple platforms, `Ctrl B` elsewhere.
 * Only use it for shortcuts that are actually bound (⌘/Ctrl+B in `MainAppProvider`, ⌘/Ctrl+K in the palette).
 *
 * @example
 * ```ts
 * shortcutLabel("B"); // "Ctrl B"
 * ```
 */
export function shortcutLabel(key: string): string {
	return APPLE ? `⌘${key}` : `Ctrl ${key}`;
}
