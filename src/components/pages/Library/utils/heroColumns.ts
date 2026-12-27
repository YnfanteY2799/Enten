import { formatSizeBytes } from "@/utils/functions/helpers.ts";
import { bySize, sizeOf } from "./space.ts";

import type { TideColumn } from "../parts/hero/TideChart.tsx";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Stand, StandGroup } from "./stand.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";
import type { WeekDay } from "./week.ts";

type T = IntlState["t"];

/** The part of *Space* for all the small ones. */
export const REST = "rest";

/** *Progress*: where the series stand. */
export function standColumns(groups: ReadonlyArray<StandGroup>, picked: Stand | null, onPick: (stand: Stand) => void, t: T): ReadonlyArray<TideColumn> {
	const most = Math.max(1, ...groups.map(({ items }) => items.length));
	return groups.map(({ stand, items }) => {
		const name = t(`library.stand.${stand}`);
		return {
			key: stand,
			name,
			items,
			figure: String(items.length),
			on: stand === picked,
			empty: items.length === 0,
			level: items.length / most,
			label: t("library.stand.show", { name, count: items.length }),
			onPress: () => onPick(stand),
		};
	});
}

/** *Space*: the largest series, and the others in one part. */
export function spaceColumns(
	items: ReadonlyArray<LibraryItem>,
	picked: number | null,
	onPick: (seriesId: number | null) => void,
	onRest: () => void,
	t: T,
): ReadonlyArray<TideColumn> {
	const { large, rest } = bySize(items);
	const restSize = sizeOf(rest);
	const most = Math.max(1, restSize, ...large.map(({ bytes }) => bytes));
	const columns = large.map((item): TideColumn => {
		const size = formatSizeBytes(item.bytes);
		return {
			key: `series-${item.seriesId}`,
			name: item.title,
			items: [item],
			figure: size,
			empty: false,
			level: item.bytes / most,
			on: item.seriesId === picked,
			label: t("library.space.show", { name: item.title, size }),
			onPress: () => onPick(item.seriesId === picked ? null : item.seriesId),
		};
	});
	if (rest.length === 0) return columns;
	const [name, size] = [t("library.space.rest", { count: rest.length }), formatSizeBytes(restSize)];
	return [
		...columns,
		{
			key: REST,
			name,
			items: rest,
			figure: size,
			empty: false,
			on: false,
			level: restSize / most,
			label: t("library.space.showRest", { name, size }),
			onPress: onRest,
		},
	];
}

/** *This week*: what comes out, and what is to be finished, on each day. */
export function weekColumns(
	week: ReadonlyArray<WeekDay>,
	picked: string | null,
	onPick: (day: string | null) => void,
	mode: Mode,
	{ t, intl }: Pick<IntlState, "t" | "intl">,
): ReadonlyArray<TideColumn> {
	const most = Math.max(1, ...week.map(({ arrivals, goals }) => arrivals.length + goals.length));
	return week.map(({ key, at, arrivals, goals }, index) => {
		const count = arrivals.length + goals.length;
		return {
			key,
			figure: String(count),
			empty: count === 0,
			on: key === picked,
			level: count / most,
			// One series can be both.
			items: [...new Set([...arrivals, ...goals].map(({ item }) => item))],
			name: index === 0 ? t("library.week.today") : intl.formatDate(at, { weekday: "short" }),
			label: t("library.week.show", { mode, count: arrivals.length, goals: goals.length, when: intl.formatDate(at, { weekday: "long", day: "numeric" }) }),
			onPress: () => onPick(key === picked ? null : key),
		};
	});
}
