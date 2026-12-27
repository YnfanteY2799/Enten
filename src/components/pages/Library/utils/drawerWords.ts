import { genreName } from "@/utils/i18n/genre.ts";
import { type DrawerKey, PICK_KEYS, type PickKey, type ShelfFilter } from "./filter.ts";

import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

type T = IntlState["t"];

/** What one choice is called. */
export function pickName(key: PickKey, value: string, mode: Mode, t: T): string {
	switch (key) {
		case "genre":
			return genreName(value, t);
		case "tag":
		case "by":
			return value;
		case "format":
			return t("library.format", { format: value });
		default:
			return t(`library.${key}.${value}`, { mode });
	}
}

function picked(filter: ShelfFilter, keys: ReadonlyArray<PickKey>, mode: Mode, t: T): Array<string> {
	const entries = keys.flatMap((key) => Object.entries(filter[key]).map(([value, on]) => ({ on, name: pickName(key, value, mode, t) })));
	return [...entries.filter(({ on }) => on).map(({ name }) => name), ...entries.filter(({ on }) => !on).map(({ name }) => t("library.without", { name }))];
}

/** What a drawer is set to, in words: "Drama", "not Horror". Empty while it is not set. */
export function drawerWords(drawer: DrawerKey, filter: ShelfFilter, mode: Mode, t: T): Array<string> {
	const { years, yours, score } = filter;
	switch (drawer) {
		case "genre":
			return picked(filter, ["genre"], mode, t);
		case "tag":
			return picked(filter, ["tag"], mode, t);
		case "year":
			return [...(years ? [years[0] === years[1] ? String(years[0]) : years.join("–")] : []), ...picked(filter, ["season"], mode, t)];
		case "length":
			return picked(filter, ["len"], mode, t);
		case "stage":
			return picked(filter, ["far"], mode, t);
		case "mine":
			return picked(filter, ["mine"], mode, t);
		case "maker":
			return picked(filter, ["format", "by"], mode, t);
		case "score":
			return [yours > 0 && t("library.least.yours", { n: yours }), score > 0 && t("library.least.score", { n: score })].filter((word) => word !== false);
	}
}

/** The whole filter in a few words: the name a new shelf starts with. */
export function filterName(filter: ShelfFilter, mode: Mode, t: T): string {
	const least = drawerWords("score", filter, mode, t);
	const years = filter.years ? drawerWords("year", { ...filter, season: {} }, mode, t) : [];
	const text = [filter.query.trim(), ...picked(filter, PICK_KEYS, mode, t), ...years, ...least].filter(Boolean).join(", ");
	return text.charAt(0).toUpperCase() + text.slice(1);
}
