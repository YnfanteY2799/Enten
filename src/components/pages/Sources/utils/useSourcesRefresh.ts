import { SOURCES_KEYS, sourcesAvailableOptions, sourcesHealthOptions, sourcesListOptions } from "@/api/Sources/index.ts";
import { useQueryClient } from "@tanstack/react-query";

import type { Mode } from "@/types/common.ts";

type SourcesRefresh = {
	refreshSources: () => void;
	refreshRepos: () => void;
	/** After sources were updated: the installed ones of both modes, and what is still on offer. Resolves once both are in. */
	refreshUpdates: () => Promise<void>;
};

/**
 * Re-read the installed sources or the repositories after a change.
 *
 * @example
 * ```ts
 * const { refreshSources, refreshRepos } = useSourcesRefresh(mode);
 * ```
 */
export default function useSourcesRefresh(mode: Mode): SourcesRefresh {
	// Hooks
	const queryClient = useQueryClient();

	// Functions
	function refreshSources(): void {
		void queryClient.invalidateQueries({ queryKey: sourcesListOptions(mode).queryKey });
		void queryClient.invalidateQueries({ queryKey: sourcesHealthOptions(mode).queryKey });
	}

	/** Also the installed lists: a refresh can update sources by itself (F85). */
	function refreshRepos(): void {
		void queryClient.invalidateQueries({ queryKey: SOURCES_KEYS.repos });
		void refreshUpdates();
	}

	async function refreshUpdates(): Promise<void> {
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: SOURCES_KEYS.list }),
			queryClient.invalidateQueries({ queryKey: sourcesAvailableOptions(mode).queryKey }),
		]);
	}

	return { refreshSources, refreshRepos, refreshUpdates };
}
