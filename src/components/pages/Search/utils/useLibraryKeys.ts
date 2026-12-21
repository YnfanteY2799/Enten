import { torrentList } from "@/api/Torrents/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import { libraryTitleKey } from "./index.ts";
import { useMemo } from "react";

import type { Mode } from "@/types/common.ts";

/**
 * Title keys of what this mode already has, to mark search rows as "In library".
 *
 * @example
 * ```ts
 * const libraryKeys = useLibraryKeys(mode);
 * ```
 */
export default function useLibraryKeys(mode: Mode): Array<string> {
	// Hooks
	const { data: torrents } = useQuery({
		queryKey: ["torrents", "library-keys", mode],
		queryFn: (): ReturnType<typeof torrentList> => torrentList(mode),
		enabled: isTauriRuntime(),
		staleTime: 60_000,
	});

	return useMemo<Array<string>>(() => {
		const keys = (torrents ?? []).map((torrent) => libraryTitleKey(torrent.name, mode)).filter(Boolean);
		return [...new Set(keys)];
	}, [torrents, mode]);
}
