import StarScore from "@/components/pages/Library/parts/StarScore.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { usualMinutes } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { CARD, EYEBROW } from "./card.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

const RING = 2 * Math.PI * 21;

function Fact({ label, children }: { label: string; children: ReactNode }): ReactNode {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<dt className={EYEBROW}>{label}</dt>
			<dd className="m-0 font-heading text-[27px] leading-none font-semibold tabular-nums">{children}</dd>
		</div>
	);
}

/**
 * The numbers of a series: its average score, how long all of it takes, your score, and how far you are.
 *
 * @example
 * ```tsx
 * <FactsStrip page={page} />
 * ```
 */
export default function FactsStrip({ page }: { page: SeriesPageModel }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { detail, item, edits, units, done } = page;
	const { averageScore, series, mode, counted } = detail;
	const total = (counted === "volume" ? series.volumes : (series.episodes ?? series.chapters)) ?? (units.length > 0 ? units.length : null);
	const minutes = mode === "anime" ? usualMinutes(units) : null;
	const hours = minutes !== null && total !== null ? (minutes * total) / 60 : null;
	const part = total ? Math.min(1, done / total) : 0;

	return (
		<dl className={cn(CARD, "m-0 flex flex-wrap items-center justify-between gap-x-8 gap-y-5 px-7 py-5")}>
			{averageScore !== null && (
				<Fact label={t("series.score")}>
					{intl.formatNumber(averageScore / 10, { minimumFractionDigits: 1 })} <span className="font-sans text-[13px] text-muted-foreground">/ 10</span>
				</Fact>
			)}
			{hours !== null && (
				<Fact label={t("series.watchTime")}>
					{hours < 1
						? t("series.minutes", { n: Math.round(hours * 60) })
						: t("series.hours", { n: intl.formatNumber(hours, { maximumFractionDigits: hours < 10 ? 1 : 0 }) })}
				</Fact>
			)}
			{mode === "manga" && series.volumes !== null && <Fact label={t("series.tab.volumes")}>{series.volumes}</Fact>}
			{item && (
				<div className="flex flex-col gap-0.5">
					<dt className={EYEBROW}>{t("library.score.label")}</dt>
					<dd className="-ml-1.5">
						<StarScore plain title={series.title} score={item.score} onChange={(score): void => edits.setScore(item, score)} className="w-40" />
					</dd>
				</div>
			)}
			<div className="flex items-center gap-3">
				<svg aria-hidden="true" viewBox="0 0 50 50" className="size-13 -rotate-90">
					<circle cx="25" cy="25" r="21" fill="none" strokeWidth="4" className="stroke-foreground/12" />
					<circle
						cx="25"
						cy="25"
						r="21"
						fill="none"
						strokeWidth="4"
						strokeLinecap={part > 0 ? "round" : "butt"}
						strokeDasharray={`${String(RING * part)} ${String(RING)}`}
						className="stroke-primary"
					/>
				</svg>
				<div>
					<dt className={EYEBROW}>{t("series.you")}</dt>
					<dd className="m-0 text-[15px] font-semibold tabular-nums">{total === null ? done : `${String(done)} / ${String(total)}`}</dd>
				</div>
			</div>
		</dl>
	);
}
