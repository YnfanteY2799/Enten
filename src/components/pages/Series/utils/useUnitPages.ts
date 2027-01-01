import { readChoice, writeChoice } from "@/utils/functions/flags.ts";
import { fits, showsOf, type ShowCount, type UnitShow } from "./unitShows.ts";
import { plain } from "@/components/pages/Library/utils/filter.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { readSpans } from "./marks.ts";
import { byFresh, freshOf, type FreshMap } from "./unitFresh.ts";
import { useEffect, useEffectEvent, useMemo, useState } from "react";

import type { SeriesPageModel } from "./useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";

/** How the episodes or chapters are shown. */
export const UNIT_VIEWS = ["cards", "list", "numbers"] as const;
export type UnitView = (typeof UNIT_VIEWS)[number];

/** What they are put in order by: their number, or when they were last news. */
export const UNIT_SORTS = ["number", "fresh"] as const;
export type UnitSort = (typeof UNIT_SORTS)[number];

/** A page of each. A long series has more than a thousand episodes. The numbers stand in rows of ten, so a page of them is a hundred. */
const PAGE_SIZE: Record<UnitView, number> = { cards: 24, list: 24, numbers: 100 };

export type UnitPages = {
	view: UnitView;
	setView: (view: UnitView) => void;
	sort: UnitSort;
	/** The orders there are. Without a single date there is only the one by number. */
	sorts: ReadonlyArray<UnitSort>;
	setSort: (sort: UnitSort) => void;
	/** The last number first, or the newest. */
	newest: boolean;
	flip: () => void;
	/** When each was last news, while they are in that order. The dates on the page say it then. */
	fresh: FreshMap | null;
	shown: ReadonlyArray<Unit>;
	/** Zero-based. */
	at: number;
	pages: number;
	size: number;
	/** How many there are on all the pages, after the filter. */
	total: number;
	turn: (page: number) => void;
	/** Which way the last page went: 1 on, -1 back, 0 when something else changed. */
	way: number;
	/** What it can be narrowed to. */
	shows: ReadonlyArray<ShowCount>;
	/** What it is narrowed to (`?show=`), or `null` for all of them. */
	show: UnitShow | null;
	setShow: (show: UnitShow | null) => void;
	/** Whether there are so many that one has to be looked for. */
	finds: boolean;
	query: string;
	setQuery: (query: string) => void;
	/** All of them again: no filter and nothing looked for. */
	reset: () => void;
};

/**
 * The page of episodes or chapters that shows, in the order and the view the user picked, narrowed to what they look for. The view is kept on
 * this device, one for anime and one for manga. The order is kept too. The filter is in the address, so Back brings it back.
 *
 * Looked for by number ("12"), by several ("26-38, 44") or by title. Trap: a title that the spoiler shield hides is not looked at, or the search
 * would give it away.
 *
 * @example
 * ```ts
 * const { shown, at, pages, turn, show, setShow } = useUnitPages(page);
 * ```
 */
export default function useUnitPages({ detail, units, selected, done, titleOf, seriesReleases }: SeriesPageModel): UnitPages {
	const { mode, series } = detail;
	const key = `enten.series.view.${mode}`;
	const sortKey = `enten.series.sort.${mode}`;
	const alone = (series.episodes ?? series.chapters ?? 0) === 1;

	// State
	const [view, setShownView] = useState<UnitView>(() => readChoice(key, UNIT_VIEWS, mode === "anime" ? "cards" : "list"));
	const [picks, setPicks] = useState<UnitSort>(() => readChoice(sortKey, UNIT_SORTS, "number"));
	// By number, someone who has not begun looks for the first one.
	const [newest, setNewest] = useState<boolean>(done > 0 || picks === "fresh");
	const [turned, setTurned] = useState<number | null>(null);
	const [way, setWay] = useState<number>(0);
	const [query, setShownQuery] = useState<string>("");

	// Hooks
	const [params, patchParams] = useUrlParams();

	// Memoized Constants
	const dates = useMemo(() => freshOf(units, seriesReleases, alone), [units, seriesReleases, alone]);

	// Constants
	const sorts = dates.size > 0 ? UNIT_SORTS : UNIT_SORTS.slice(0, 1);
	const sort = sorts.find((one) => one === picks) ?? "number";
	const size = PAGE_SIZE[view];
	const shows = showsOf(units);
	const asked = params.get("show");
	const show = shows.find(({ value }) => value === asked)?.value ?? null;
	const gone = asked !== null && show === null && units.length > 0;
	const finds = units.length > PAGE_SIZE.cards;
	const words = plain(query.trim());
	// "26-" is on its way to be "26-38".
	const numbered = new Set(words === "" ? [] : readSpans(words.replace(/[\s,;–—~-]+$/, ""), units).units);
	const narrowed = units.filter((unit) => {
		if (!fits(unit, show)) return false;
		if (words === "" || numbered.has(unit)) return true;
		const title: string = plain(titleOf(unit) ?? "");
		return title.includes(words);
	});
	const list = sort === "fresh" ? byFresh(narrowed, dates, newest) : newest ? [...narrowed].reverse() : narrowed;
	const pages = Math.max(1, Math.ceil(list.length / size));
	// Until a page is turned, the one with the picked unit shows. By what is new, the news is on the first page.
	const picked = list.findIndex((unit) => unit.id === selected?.id);
	const at = Math.min(turned ?? (sort === "fresh" ? 0 : Math.floor(Math.max(0, picked) / size)), pages - 1);

	// Memoized Functions
	const forget = useEffectEvent((): void => patchParams({ show: null }));

	// Effects
	// The last one to watch was watched: all of them show again. Left in the address, the filter would come back by itself with a later mark.
	useEffect(() => {
		if (gone) forget();
	}, [gone]);

	// Functions
	function start(): void {
		setTurned(null);
		setWay(0);
	}

	return {
		view,
		setView: (next): void => {
			// The first one that shows stays on the page.
			setTurned((prev) => (prev === null ? null : Math.floor((at * size) / PAGE_SIZE[next])));
			setWay(0);
			setShownView(next);
			writeChoice(key, next);
		},
		sort,
		sorts,
		setSort: (next): void => {
			start();
			setPicks(next);
			setNewest(next === "fresh" || done > 0);
			writeChoice(sortKey, next);
		},
		fresh: sort === "fresh" ? dates : null,
		newest,
		flip: (): void => {
			setNewest((prev) => !prev);
			setTurned(0);
			setWay(0);
		},
		shown: list.slice(at * size, (at + 1) * size),
		at,
		pages,
		size,
		total: list.length,
		turn: (next): void => {
			setWay(Math.sign(next - at));
			setTurned(next);
		},
		way,
		shows,
		show,
		setShow: (next): void => {
			start();
			patchParams({ show: next });
		},
		finds,
		query,
		setQuery: (next): void => {
			start();
			setShownQuery(next);
		},
		reset: (): void => {
			start();
			setShownQuery("");
			patchParams({ show: null });
		},
	};
}
