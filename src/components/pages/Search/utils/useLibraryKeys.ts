import { libraryListOptions, type LibraryItem } from "@/api/Library/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import { titleKeys } from "./index.ts";
import { useMemo } from "react";

import type { Mode } from "@/types/common.ts";

const NONE: ReadonlyArray<LibraryItem> = [];

/**
 * The library of a mode and the names it goes by, to mark the releases of what you have as "In library" and put them first.
 *
 * @example
 * ```ts
 * const { items, keys } = useLibraryKeys(mode);
 * ```
 */
export default function useLibraryKeys(mode: Mode): { items: ReadonlyArray<LibraryItem>; keys: Array<string> } {
	// Hooks
	const { data: items = NONE } = useQuery({ ...libraryListOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const keys = useMemo(() => [...new Set(items.flatMap(titleKeys))], [items]);

	return { items, keys };
}
