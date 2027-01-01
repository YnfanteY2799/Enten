import StarScore from "@/components/pages/Library/parts/StarScore.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { TRACKER_NAMES } from "@/utils/consts/trackers.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { EYEBROW } from "./card.ts";
import Rolling from "./Rolling.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { LibraryItem } from "@/api/Library/index.ts";

const oneDigit = (value: number, intl: IntlState["intl"]): string => intl.formatNumber(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Yours, or theirs while it is not in the library. */
function ScoreNumber({ item, theirs }: { item: LibraryItem | null; theirs: number | null }): ReactNode {
	// Hooks
	const { intl } = useIntl();

	if (!item) return oneDigit(theirs ?? 0, intl);
	if (item.score === null) return <span className="text-muted-foreground">–</span>;
	return Number.isInteger(item.score) ? <Rolling value={item.score} /> : oneDigit(item.score, intl);
}

type ScoreWordsProps = {
	yours: number | null;
	theirs: number | null;
	/** Who says theirs. */
	from: { tracker?: string };
};

/** Theirs, and how far yours is from it. */
function ScoreWords({ yours, theirs, from }: ScoreWordsProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Functions
	function apartText(): string | null {
		if (yours === null) return t("series.score.none");
		if (theirs === null) return null;
		const apart = Math.round((yours - theirs) * 10) / 10;
		if (apart === 0) return t("series.score.same");
		return t(apart > 0 ? "series.score.above" : "series.score.below", { n: oneDigit(Math.abs(apart), intl) });
	}

	return (
		<p className="mt-2.5 flex flex-wrap justify-between gap-x-3 text-[12.5px] text-muted-foreground tabular-nums">
			{theirs !== null && <span className="font-semibold text-foreground">{t("series.score.anilist", { n: oneDigit(theirs, intl), ...from })}</span>}
			<span>{apartText()}</span>
		</p>
	);
}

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
	const t = useT();

	// Constants
	const { detail, item, edits } = page;
	const theirs = detail.averageScore === null ? null : detail.averageScore / 10;
	const yours = item?.score ?? null;
	const from = detail.factsFrom ? { tracker: TRACKER_NAMES[detail.factsFrom] } : {};
	const label = item ? t("library.score.label") : t("series.progress.anilist", from);
	const fills = item ? yours : theirs;

	if (!item && theirs === null) return null;
	return (
		<section data-score-scale aria-label={label} className={cn("flex flex-col", className)}>
			<h3 className={EYEBROW}>{label}</h3>
			<div className="mt-1.5 flex h-9 items-center justify-between gap-3">
				<span aria-hidden={item !== null} className="font-heading text-[32px] leading-none font-semibold tabular-nums">
					<ScoreNumber item={item} theirs={theirs} />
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
			{item && <ScoreWords yours={yours} theirs={theirs} from={from} />}
		</section>
	);
}
