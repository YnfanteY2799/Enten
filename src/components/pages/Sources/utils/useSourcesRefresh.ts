import { useQueryClient } from "@tanstack/react-query";

import type { Mode } from "@/types/common.ts";

/**
 * Re-read the installed sources or the repositories after a change.
 *
 * @example
 * ```ts
 * const { refreshSources, refreshRepos } = useSourcesRefresh(mode);
 * ```
 */
export default function useSourcesRefresh(mode: Mode): { refreshSources: () => void; refreshRepos: () => void } {
	// Hooks
	const queryClient = useQueryClient();

	// Functions
	function refreshSources(): void {
		void queryClient.invalidateQueries({ queryKey: ["sources", mode] });
		void queryClient.invalidateQueries({ queryKey: ["sources-health", mode] });
	}

	/** Also the installed lists: a refresh can update sources by itself (F85). */
	function refreshRepos(): void {
		void queryClient.invalidateQueries({ queryKey: ["repos"] });
		void queryClient.invalidateQueries({ queryKey: ["sources"] });
		void queryClient.invalidateQueries({ queryKey: ["sources-available", mode] });
	}

	return { refreshSources, refreshRepos };
}
