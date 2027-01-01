import { parseTitle, type ParsedRelease } from "@/api/Parse/index.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { SeriesPageModel } from "./useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { Release } from "./releases.ts";

/** More than three columns are hard to read across. */
const MOST = 3;

/** One column: a release, with its file when it is here, or a file no source lists any more. */
export type Compared = {
	key: string;
	name: string;
	parsed: ParsedRelease;
	sizeBytes: number | null;
	release: Release | null;
	file: LibraryFile | null;
	/** The first of the sources' list. */
	best: boolean;
};

export type Comparison = {
	open: boolean;
	setOpen: (open: boolean) => void;
	/** Everything that can be put in the table: what you have first, then the best first. */
	all: ReadonlyArray<Compared>;
	/** What is in the table, in that order. */
	picked: ReadonlyArray<Compared>;
	/** In or out. A fourth one takes the place of the first that is not yours. */
	toggle: (key: string) => void;
};

/**
 * Which releases of the picked unit stand side by side (F164). It starts with what you have and the best ones, and keeps your choice while the
 * same unit is picked. Open or not is in the address (`?compare=1`).
 *
 * @example
 * ```ts
 * const comparison = useComparison(page);
 * ```
 */
export default function useComparison({ detail, selected, allReleases, mine }: SeriesPageModel): Comparison {
	// State
	const [choice, setChoice] = useState<{ of: number; keys: ReadonlyArray<string> } | null>(null);

	// Hooks
	const [params, patchParams] = useUrlParams();
	const open = params.get("compare") === "1";
	const file = selected?.file && !selected.file.missing ? selected.file : null;
	// Nobody lists it any more, or not under this name: it is compared by what its own name says.
	const alone = file !== null && ![...mine.values()].some(({ id }) => id === file.id) ? file : null;
	const { data: said } = useQuery({
		queryKey: ["parse", detail.mode, alone?.name],
		queryFn: () => parseTitle(alone?.name ?? "", detail.mode),
		enabled: open && alone !== null,
		staleTime: Number.POSITIVE_INFINITY,
	});

	// Constants
	const of = selected?.id ?? 0;
	const listed = allReleases.map(
		(release, index): Compared => ({
			release,
			key: release.key,
			best: index === 0,
			name: release.hit.title,
			parsed: release.parsed,
			sizeBytes: release.hit.sizeBytes,
			file: mine.get(release.key) ?? null,
		}),
	);
	// Enten read the group and the resolution when the file came in, also from names it has changed since.
	const own: ReadonlyArray<Compared> =
		alone && said
			? [
					{
						file: alone,
						best: false,
						release: null,
						name: alone.name,
						sizeBytes: alone.bytes,
						key: `file-${String(alone.id)}`,
						parsed: { ...said, group: alone.group ?? said.group, resolution: alone.resolution ?? said.resolution },
					},
				]
			: [];
	const all = [...own, ...listed.filter((one) => one.file !== null), ...listed.filter((one) => one.file === null)];
	const keys = choice?.of === of ? choice.keys : all.slice(0, MOST).map(({ key }) => key);
	const compared = new Set(keys);

	// Functions
	function toggle(key: string): void {
		if (keys.includes(key)) {
			setChoice({ of, keys: keys.filter((one) => one !== key) });
			return;
		}
		const yours = new Set(all.filter((one) => one.file !== null).map((one) => one.key));
		const out = keys.length < MOST ? undefined : (keys.find((one) => !yours.has(one)) ?? keys[0]);
		setChoice({ of, keys: [...keys.filter((one) => one !== out), key] });
	}

	return {
		all,
		open,
		toggle,
		picked: all.filter(({ key }) => compared.has(key)),
		setOpen: (next) => patchParams({ compare: next ? "1" : null }),
	};
}
