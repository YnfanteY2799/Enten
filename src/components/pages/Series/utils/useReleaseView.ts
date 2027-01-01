import { RELEASE_SORTS, sortReleases, type ReleaseSort } from "./releaseSort.ts";
import { readChoice, writeChoice } from "@/utils/functions/flags.ts";
import { useState } from "react";

import type { SeriesPageModel } from "./useSeriesPage.ts";
import type { Release } from "./releases.ts";

type UseReleaseView = {
	sort: ReleaseSort;
	setSort: (sort: ReleaseSort) => void;
	/** Every row, and not only the first ones. */
	all: boolean;
	toggleAll: () => void;
	/** The episode, chapter or volume has its file. */
	has: boolean;
	/** The releases that are here, and the others in the order that is picked. */
	held: ReadonlyArray<Release>;
	others: ReadonlyArray<Release>;
	/** The ones that are drawn. */
	shown: ReadonlyArray<Release>;
	/** There is a fold between the ones that are here and the others. */
	tucks: boolean;
	/** The others were asked for. */
	apart: boolean;
	setApart: (apart: boolean) => void;
	/** The row with the order and the quality shows. */
	tools: boolean;
};

/** Rows before *Show all*. */
export const SHOWN = 5;
const SORT_KEY = "enten.series.releases.sort";

/**
 * Which releases the picker shows, and in which order. What is here stands on top, and while it is one of them the others wait for a press.
 *
 * @example
 * ```ts
 * const { shown, tucks, apart, setApart } = useReleaseView(page);
 * ```
 */
export default function useReleaseView({ selected, releases, releasesState, mine }: SeriesPageModel): UseReleaseView {
	// State
	const [all, setAll] = useState<boolean>(false);
	/** The unit whose other versions are asked for. Another one begins with its own again. */
	const [othersOf, setOthersOf] = useState<number | null>(null);
	const [sort, setSort] = useState<ReleaseSort>(() => readChoice(SORT_KEY, RELEASE_SORTS, "best"));

	// Constants
	const has = Boolean(selected?.file && !selected.file.missing);
	// The one that is here never hides behind *Show all*.
	const held = releases.filter(({ key }) => mine.has(key));
	const others = sortReleases(
		releases.filter(({ key }) => !mine.has(key)),
		sort,
	);
	const tucks = has && held.length > 0 && others.length > 0;
	const apart = othersOf !== null && othersOf === selected?.id;
	const tucked = tucks && !apart;
	const sorted = [...held, ...others];
	const shown = tucked ? held : all ? sorted : sorted.slice(0, Math.max(SHOWN, held.length));
	const asking = releasesState === "asking";
	const ready = releasesState === "ready";
	// While they are asked about something that is here nobody knows yet, and the row would come only to go again.
	const tools = releasesState !== "off" && !(ready && tucked) && !(asking && has && !apart);

	// Functions
	function setApart(next: boolean): void {
		setOthersOf(next ? (selected?.id ?? null) : null);
	}

	function changeSort(next: ReleaseSort): void {
		setSort(next);
		writeChoice(SORT_KEY, next);
	}

	return { sort, setSort: changeSort, all, toggleAll: () => setAll((prev) => !prev), has, held, others, shown, tucks, apart, setApart, tools };
}
