import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useState } from "react";

import type { Release } from "./releases.ts";

/** More than three columns do not fit beside the picker. */
const MOST = 3;

export type Comparison = {
	open: boolean;
	setOpen: (open: boolean) => void;
	/** The releases in the table, in the order of the picker. */
	picked: ReadonlyArray<Release>;
	has: (release: Release) => boolean;
	/** In or out. A fourth one takes the place of the first. */
	toggle: (release: Release) => void;
};

/**
 * Which releases stand side by side (F164). It starts with the three best and keeps your choice while the same unit is picked. Open or not
 * is in the address (`?compare=1`).
 *
 * @example
 * ```ts
 * const comparison = useComparison(page.releases, `${unit.id}`);
 * ```
 */
export default function useComparison(releases: ReadonlyArray<Release>, of: string): Comparison {
	// State
	const [choice, setChoice] = useState<{ of: string; keys: ReadonlyArray<string> } | null>(null);

	// Hooks
	const [params, patchParams] = useUrlParams();

	// Constants
	const keys = choice?.of === of ? choice.keys : releases.slice(0, MOST).map(({ key }) => key);

	// Functions
	function toggle({ key }: Release): void {
		const next = keys.includes(key) ? keys.filter((one) => one !== key) : [...keys, key].slice(-MOST);
		setChoice({ of, keys: next });
	}

	return {
		toggle,
		has: ({ key }) => keys.includes(key),
		open: params.get("compare") === "1",
		picked: releases.filter(({ key }) => keys.includes(key)),
		setOpen: (open) => patchParams({ compare: open ? "1" : null }),
	};
}
