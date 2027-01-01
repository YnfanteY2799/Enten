import HeartButton from "@/components/pages/Library/parts/HeartButton.tsx";
import { lengthText, usualMinutes } from "../utils/words.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { TRACKER_NAMES } from "@/utils/consts/trackers.ts";
import { StarIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/** Genres shown before the row gets too long. */
const MOST_GENRES = 4;

/**
 * The line under the title: the average score, whether it still comes out, the heart, how long it is, and its genres.
 *
 * @example
 * ```tsx
 * <HeroFacts page={page} />
 * ```
 */
export default function HeroFacts({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { detail, edits, units } = page;
	const { series, mode, averageScore, favorite, factsFrom } = detail;
	const { seriesId, title, status, genres } = series;
	const average = t("series.score.average", factsFrom ? { tracker: TRACKER_NAMES[factsFrom] } : undefined);
	const length = lengthText(series, mode, usualMinutes(units), t);

	return (
		<div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[14px]">
			{averageScore !== null && (
				<span className="inline-flex items-center gap-1.5 font-semibold tabular-nums" title={average}>
					<StarIcon aria-hidden weight="fill" className="size-4 text-primary" />
					<span className="sr-only">{average}:</span>
					{intl.formatNumber(averageScore / 10, { minimumFractionDigits: 1 })}
				</span>
			)}
			{status && (
				<span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-foreground/8 px-3 text-[13px] font-medium">
					<span aria-hidden className={cn("size-1.5 rounded-full", status === "RELEASING" ? "bg-primary" : "bg-foreground/40")} />
					{t("series.airing", { status, mode })}
				</span>
			)}
			<HeartButton
				title={title}
				on={favorite}
				className="size-9 bg-card/60 ring-1 ring-border/60"
				onChange={(on): void => edits.setFavorite({ seriesId: seriesId ?? 0, title }, on)}
			/>
			{length !== "" && <span className="text-foreground/75">{length}</span>}
			{genres.length > 0 && (
				<ul aria-label={t("series.genres")} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
					{genres.slice(0, MOST_GENRES).map((genre) => (
						<li key={genre} className="inline-flex h-6.5 items-center rounded-full border border-border/80 px-3 text-[12.5px] font-medium">
							{genreName(genre, t)}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
