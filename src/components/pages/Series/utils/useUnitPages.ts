import { readChoice, writeChoice } from "@/utils/functions/flags.ts";
import { useState } from "react";

import type { SeriesPageModel } from "./useSeriesPage.ts";
import type { Unit } from "@/api/Library/index.ts";

/** How the episodes or chapters are shown. */
export const UNIT_VIEWS = ["cards", "list", "numbers"] as const;
export type UnitView = (typeof UNIT_VIEWS)[number];

/** A page of each. A long series has more than a thousand episodes, and as numbers many fit. */
const PAGE_SIZE: Record<UnitView, number> = { cards: 24, list: 24, numbers: 120 };

export type UnitPages = {
	view: UnitView;
	setView: (view: UnitView) => void;
	newest: boolean;
	flip: () => void;
	shown: ReadonlyArray<Unit>;
	/** Zero-based. */
	at: number;
	pages: number;
	size: number;
	turn: (page: number) => void;
	/** Which way the last page went: 1 on, -1 back, 0 when something else changed. */
	way: number;
};

/**
 * The page of episodes or chapters that shows, in the order and the view the user picked. The view is kept on this device, one for anime and one
 * for manga.
 *
 * @example
 * ```ts
 * const { shown, at, pages, turn } = useUnitPages(page);
 * ```
 */
export default function useUnitPages({ detail, units, selected, done }: SeriesPageModel): UnitPages {
	const { mode } = detail;
	const key = `enten.series.view.${mode}`;

	// State
	const [view, setShownView] = useState<UnitView>(() => readChoice(key, UNIT_VIEWS, mode === "anime" ? "cards" : "list"));
	// Someone who has not begun looks for the first one.
	const [newest, setNewest] = useState<boolean>(done > 0);
	const [turned, setTurned] = useState<number | null>(null);
	const [way, setWay] = useState<number>(0);

	// Constants
	const size = PAGE_SIZE[view];
	const list = newest ? [...units].reverse() : units;
	const pages = Math.max(1, Math.ceil(list.length / size));
	// Until a page is turned, the one with the picked unit shows.
	const picked = list.findIndex((unit) => unit.id === selected?.id);
	const at = Math.min(turned ?? Math.floor(Math.max(0, picked) / size), pages - 1);

	return {
		view,
		setView: (next): void => {
			// The first one that shows stays on the page.
			setTurned((prev) => (prev === null ? null : Math.floor((at * size) / PAGE_SIZE[next])));
			setWay(0);
			setShownView(next);
			writeChoice(key, next);
		},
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
		turn: (next): void => {
			setWay(Math.sign(next - at));
			setTurned(next);
		},
		way,
	};
}
