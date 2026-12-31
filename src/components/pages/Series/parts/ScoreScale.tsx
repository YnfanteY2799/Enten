import StarScore from "@/components/pages/Library/parts/StarScore.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { TRACKER_NAMES } from "@/utils/consts/trackers.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { EYEBROW } from "./card.ts";
import Rolling from "./Rolling.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * Your score and the average of who told Enten about the series on one scale from 0 to 10: yours fills it, theirs is a mark on it, and the words say how far apart they are.
 *
 * Without the series in the library there is only theirs, which then fills it. Nothing when there is neither.
 *
 * @example
 * ```tsx
 * <ScoreScale page={page} className="w-56" />
 * ```
 */
export default function ScoreScale({ page, className }: { page: SeriesPageModel; className?: string }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { detail, item, edits } = page;
	const theirs = detail.averageScore === null ? null : detail.averageScore / 10;
	const yours = item?.score ?? null;
	const from = detail.factsFrom ? { tracker: TRACKER_NAMES[detail.factsFrom] } : {};
	const label = item ? t("library.score.label") : t("series.progress.anilist", from);
	const fills = item ? yours : theirs;
	const apart = yours === null || theirs === null ? null : Math.round((yours - theirs) * 10) / 10;

	// Functions
	const one = (value: number): string => intl.formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

	function renderApart(): ReactNode {
		if (apart === null) return !item || yours !== null ? null : t("series.score.none");
		if (apart === 0) return t("series.score.same");
		return t(apart > 0 ? "series.score.above" : "series.score.below", { n: one(Math.abs(apart)) });
	}

	if (!item && theirs === null) return null;
	return (
		<section data-score-scale aria-label={label} className={cn("flex flex-col", className)}>
			<h3 className={EYEBROW}>{label}</h3>
			<div className="mt-1.5 flex h-9 items-center justify-between gap-3">
				<span aria-hidden={item !== null} className="font-heading text-[32px] leading-none font-semibold tabular-nums">
					{item ? (
						yours === null ? (
							<span className="text-muted-foreground">–</span>
						) : Number.isInteger(yours) ? (
							<Rolling value={yours} />
						) : (
							one(yours)
						)
					) : (
						one(theirs ?? 0)
					)}
				</span>
				{item && (
					<StarScore plain title={detail.series.title} score={item.score} onChange={(score): void => edits.setScore(item, score)} className="-mr-1.5 w-40" />
				)}
			</div>
			<div aria-hidden className="relative mt-3.5 h-1.5">
				<span className="absolute inset-0 overflow-hidden rounded-full bg-foreground/12">
					<span
						style={{ transform: `scaleX(${String((fills ?? 0) / 10)})` }}
						className="block size-full origin-left bg-primary transition-transform duration-500 ease-out motion-reduce:transition-none"
					/>
				</span>
				{item && theirs !== null && (
					<span
						style={{ left: `${String(theirs * 10)}%` }}
						className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-foreground shadow-[0_0_0_2px_var(--color-card)]"
					/>
				)}
			</div>
			{item && (
				<p className="mt-2.5 flex flex-wrap justify-between gap-x-3 text-[12.5px] text-muted-foreground tabular-nums">
					{theirs !== null && <span className="font-semibold text-foreground">{t("series.score.anilist", { n: one(theirs), ...from })}</span>}
					<span>{renderApart()}</span>
				</p>
			)}
		</section>
	);
}
