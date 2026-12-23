import { useSettingsSlice } from "@/stores/settingsStore.ts";

import type { SearchAsks } from "./index.ts";

/**
 * How Search asks the sources (all at once, or in order): `sources.searchMode`, shared with the gear sheet and Settings.
 *
 * @example
 * ```ts
 * const searchAsks = useSearchAsks();
 * searchAsks.change("ordered");
 * ```
 */
export default function useSearchAsks(): { value: SearchAsks; ready: boolean; change: (next: SearchAsks) => void } {
	// Hooks
	const { value, ready, patch } = useSettingsSlice("sources");

	return { value: value.searchMode, ready, change: (next): void => patch({ searchMode: next }) };
}
