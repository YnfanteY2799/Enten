import { seasonText, usualMinutes } from "../utils/words.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { CARD } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * The plain facts, one per line: who made it, when, what it is, how long, and its folder.
 *
 * @example
 * ```tsx
 * <InfoList page={page} />
 * ```
 */
export default function InfoList({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { detail, units } = page;
	const { series, author, mode, folder } = detail;
	const { studio, year, format, episodes, chapters, volumes } = series;
	const minutes = usualMinutes(units);
	const rows: ReadonlyArray<[string, ReactNode]> = [
		["studio", mode === "anime" ? studio : null],
		["author", mode === "manga" ? author : null],
		["season", mode === "anime" ? seasonText(series, t) : year],
		["format", format && [t("library.format", { format }), minutes !== null && t("series.each", { n: minutes })].filter(Boolean).join(" · ")],
		["episodes", episodes],
		["chapters", chapters],
		["volumes", volumes],
	];

	return (
		<dl className={cn(CARD, "m-0 px-4 py-1.5 text-[14px]")}>
			{rows
				.filter(([, value]) => value !== null && value !== "")
				.map(([name, value]) => (
					<div key={name} className="flex justify-between gap-4 border-b border-border/50 py-2.5 last:border-b-0">
						<dt className="text-muted-foreground">{t(`series.info.${name}`)}</dt>
						<dd className="m-0 text-right font-semibold">{value}</dd>
					</div>
				))}
			{folder && (
				<div className="flex justify-between gap-4 py-2.5">
					<dt className="text-muted-foreground">{t("series.info.folder")}</dt>
					<dd title={folder} className="m-0 min-w-0 truncate font-mono text-[12.5px] [direction:rtl]">
						<bdi>{folder}</bdi>
					</dd>
				</div>
			)}
		</dl>
	);
}
