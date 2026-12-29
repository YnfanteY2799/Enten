import { franchisesOptions } from "@/api/Library/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";

import type { Franchise } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

/** The same one each time, so the shelf is not folded again. */
const NONE: ReadonlyArray<Franchise> = [];

/**
 * The stories whose parts share a card (D-88). `on`: off, every series has its own.
 *
 * @example
 * ```ts
 * const franchises = useFranchises("anime", prefs.groupFranchises && !selecting);
 * ```
 */
export default function useFranchises(mode: Mode, on: boolean): ReadonlyArray<Franchise> {
	// Hooks
	const { data } = useQuery({ ...franchisesOptions(mode), enabled: on && isTauriRuntime() });

	return on && data ? data : NONE;
}
