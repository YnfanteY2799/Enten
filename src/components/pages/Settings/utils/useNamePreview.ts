import { keepPreviousData, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { libraryNamesPreview, type NamePreview } from "@/api/Library/index.ts";
import { useEffect, useState } from "react";

import type { LibraryNames } from "@/stores/settingsStore.ts";

const TYPING_MS = 180;

/**
 * How files would be called with these templates, a moment after the typing stops. The last answer stays until the next one is here.
 *
 * @example
 * ```ts
 * const { data } = useNamePreview({ ...names, episode: draft });
 * ```
 */
export default function useNamePreview(names: LibraryNames): UseQueryResult<ReadonlyArray<NamePreview>> {
	// State
	const [asked, setAsked] = useState<LibraryNames>(names);

	// Constants
	const text = JSON.stringify(names);

	// Effects
	useEffect(() => {
		const timer = window.setTimeout(() => setAsked(JSON.parse(text) as LibraryNames), TYPING_MS);
		return (): void => window.clearTimeout(timer);
	}, [text]);

	return useQuery({
		queryKey: ["library-names-preview", asked],
		queryFn: () => libraryNamesPreview(asked),
		placeholderData: keepPreviousData,
		staleTime: 60_000,
	});
}
