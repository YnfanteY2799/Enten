import { savedSearchesAdd, savedSearchesOptions, savedSearchesRemove, type SavedSearchFilters } from "@/api/Search/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { sameSavedFilters } from "./index.ts";

import type { Mode } from "@/types/common.ts";

type SaveSearch = {
	/** There is a saved search with these words. */
	saved: boolean;
	/** It has other filters than now: saving updates it. */
	changed: boolean;
	busy: boolean;
	onToggle: () => void;
};

/**
 * Saves a search, or takes it out of the saved ones (D-76 b). Filters alone are not a search to keep: with no words there is no Save, and this is
 * `undefined`. One saved search per words: saving them with other filters updates it.
 *
 * @example
 * ```ts
 * const save = useSaveSearch("anime", "frieren", { resolution: "1080" });
 * ```
 */
export default function useSaveSearch(mode: Mode, query: string, filters: SavedSearchFilters): SaveSearch | undefined {
	// Hooks
	const client = useQueryClient();

	// Constants
	const desktop = isTauriRuntime();
	const savedOptions = savedSearchesOptions(mode);

	// Queries
	const { data: saved = [] } = useQuery({ ...savedOptions, enabled: desktop });

	// Constants
	const entry = saved.find((one) => one.query === query) ?? null;
	const changed = entry !== null && !sameSavedFilters(entry.filters, filters);

	// Mutations
	const toggle = useMutation({
		mutationFn: () => (entry && !changed ? savedSearchesRemove(mode, entry.id) : savedSearchesAdd(mode, query, filters)),
		onSuccess: (next) => client.setQueryData(savedOptions.queryKey, next),
	});

	if (!desktop || query === "") return undefined;
	return { saved: entry !== null, changed, busy: toggle.isPending, onToggle: () => toggle.mutate() };
}
