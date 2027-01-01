import { dateParts, seasonText, usualMinutes, nextWhen } from "./words.ts";
import { longText } from "@/components/pages/Library/utils/words.ts";
import { genreName } from "@/utils/i18n/genre.ts";

import type { SeriesPageModel } from "./useSeriesPage.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { ReactNode } from "react";

/** A fact by the name of its words (`series.info.`). One without a value is not shown. */
export type Row = readonly [name: string, value: ReactNode];

/** Other names shown. A tracker can have twenty, most of them in scripts nobody here reads. */
const MOST_NAMES = 3;

function dayText(at: number | null | undefined, intl: IntlState["intl"]): string | null {
	return at ? intl.formatDate(at, dateParts(at)) : null;
}

/** What the series is. */
export function aboutRows({ detail, units, total }: SeriesPageModel, words: IntlState): ReadonlyArray<Row> {
	const { t, intl } = words;
	const { series, author, mode, synonyms } = detail;
	const { studio, year, format, status, episodes, chapters, genres, nextAiring, titleNative, titleRomaji, title } = series;
	const minutes = usualMinutes(units);
	const dates = units.flatMap(({ airedAt }) => (airedAt === null ? [] : [airedAt])).sort((a, b) => a - b);
	const [first, last] = [dates[0], dates[dates.length - 1]];
	const names = [...new Set([titleRomaji, ...synonyms])].filter((name) => name && name !== title && name !== titleNative).slice(0, MOST_NAMES);

	return [
		["studio", mode === "anime" ? studio : null],
		["author", mode === "manga" ? author : null],
		["season", mode === "anime" ? seasonText(series, t) : year],
		["status", status && t("series.airing", { status, mode })],
		[
			"aired",
			mode === "anime" && first !== undefined && last !== undefined && first !== last ? `${dayText(first, intl) ?? ""} – ${dayText(last, intl) ?? ""}` : null,
		],
		["next", nextAiring && nextWhen(nextAiring, words)],
		["format", format && [t("library.format", { format }), minutes !== null && t("series.each", { n: minutes })].filter(Boolean).join(" · ")],
		["episodes", episodes],
		["chapters", chapters],
		["volumes", series.volumes],
		["runtime", mode === "anime" && minutes !== null && total !== null && total > 1 ? longText(minutes * total, t) : null],
		["genres", genres.map((genre) => genreName(genre, t)).join(", ")],
		["native", titleNative !== title ? titleNative : null],
		["names", names.join(" · ")],
	];
}

/** Your time with it. */
export function yourRows(item: LibraryItem, { t, intl }: IntlState): ReadonlyArray<Row> {
	return [
		["added", dayText(item.addedAt, intl)],
		["started", dayText(item.startedAt, intl)],
		["finished", dayText(item.completedAt, intl)],
		["last", dayText(item.lastActivityAt, intl)],
		["repeats", item.repeats > 0 ? t("series.info.repeats.times", { count: item.repeats }) : null],
		["again", dayText(item.againSince, intl)],
	];
}
