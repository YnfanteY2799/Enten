import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ShelfPicture from "../ShelfPicture.tsx";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Guess } from "../../utils/unsorted.ts";
import type { ReactNode } from "react";

/**
 * What Enten thinks the files of a name are: the cover and the title of the series, how sure it is, or that it knows of none.
 *
 * @example
 * ```tsx
 * <UnsortedGuess series={first} guess="likely" />
 * ```
 */
export default function UnsortedGuess({ series, guess }: { series: SeriesCard | undefined; guess: Guess }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<>
			{series ? (
				<ShelfPicture item={series} className="h-17 w-12 shrink-0 rounded-[10px]" />
			) : (
				<span
					aria-hidden
					className="grid h-17 w-12 shrink-0 place-items-center rounded-[10px] border border-dashed border-foreground/25 text-[18px] text-muted-foreground"
				>
					?
				</span>
			)}
			<div className="min-w-0 flex-1">
				<p className="line-clamp-2 text-[14.5px] leading-snug font-medium">{series?.title ?? t("library.unsorted.guess.none")}</p>
				<p className="mt-0.5 truncate text-[13px] text-muted-foreground tabular-nums">
					{series
						? [t(`library.unsorted.guess.${guess}`), series.year, series.format && t("library.format", { format: series.format })].filter(Boolean).join(" · ")
						: t("library.unsorted.guess.none.hint")}
				</p>
			</div>
		</>
	);
}
