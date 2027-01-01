import { LIBRARY_KEY } from "@/api/Library/index.ts";
import { searchSigns, type ReleaseSigns, type SearchHit } from "@/api/Search/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { hitKey } from "./index.ts";

import type { Mode } from "@/types/common.ts";

const NONE: Readonly<Record<string, ReleaseSigns>> = {};

/**
 * What each result is to the user, by `hitKey`. Asked again when rows come in, and when the library, a rule or what was watched changes.
 *
 * `run` names the list: the search it belongs to. The signs of another one never show on it.
 *
 * @example
 * ```ts
 * const signsByKey = useSigns(items, mode, `search:${runId}`);
 * ```
 */
export default function useSigns(items: ReadonlyArray<SearchHit>, mode: Mode, run: string): Readonly<Record<string, ReleaseSigns>> {
	// Constants
	// Rows only ever come in, and a row that a second source has too counts one more.
	const stamp = items.reduce((sum, hit) => sum + hit.sourceCount, items.length);

	// Hooks
	const { data } = useQuery({
		queryKey: [LIBRARY_KEY, mode, "signs", run, stamp] as const,
		queryFn: () =>
			searchSigns(
				mode,
				items.map((hit, index) => ({ key: hitKey(hit, index), hit })),
			),
		enabled: isTauriRuntime() && items.length > 0,
		placeholderData: (previous, query) => (query?.queryKey[query.queryKey.length - 2] === run ? previous : undefined),
		gcTime: 60_000,
		retry: false,
	});

	// Memoized Constants
	return useMemo(() => (data ? Object.fromEntries(data.map((signs) => [signs.key, signs])) : NONE), [data]);
}
