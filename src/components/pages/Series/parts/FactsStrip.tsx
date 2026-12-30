import { animate, m, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import StarScore from "@/components/pages/Library/parts/StarScore.tsx";
import { longText } from "@/components/pages/Library/utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { usualMinutes } from "../utils/words.ts";
import { useEffect, type ReactNode } from "react";
import { CARD, EYEBROW, PILL } from "./card.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ProgressTrack from "./ProgressTrack.tsx";
import QuickCount from "./QuickCount.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";

/** Counts up to a score as the page opens. */
function CountUp({ value }: { value: number }): ReactNode {
	// Hooks
	const { intl } = useIntl();
	const reduce = Boolean(useReducedMotion());
	const at = useMotionValue(reduce ? value : 0);
	const text = useTransform(at, (now) => intl.formatNumber(now, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

	// Effects
	useEffect(() => {
		const run = animate(at, value, reduce ? { duration: 0 } : { duration: 0.9, ease: MOTION_EASE_OUT });
		return (): void => run.stop();
	}, [at, value, reduce]);

	return (
		<>
			<m.span aria-hidden>{text}</m.span>
			<span className="sr-only">{intl.formatNumber(value, { minimumFractionDigits: 1 })}</span>
		</>
	);
}

function Fact({ label, children }: { label: string; children: ReactNode }): ReactNode {
	return (
		<div className="flex min-w-0 flex-col gap-1.5">
			<dt className={EYEBROW}>{label}</dt>
			<dd className="m-0 flex h-8 items-center gap-1.5 font-heading text-[27px] leading-none font-semibold tabular-nums">{children}</dd>
		</div>
	);
}

/**
 * Where you are in the series, with the count to change it and the whole of it as a line; beside it the average score, yours, and how long it
 * takes or how much is left.
 *
 * @example
 * ```tsx
 * <FactsStrip page={page} onEdit={() => setTracking(true)} />
 * ```
 */
export default function FactsStrip({ page, onEdit }: { page: SeriesPageModel; onEdit: () => void }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { detail, item, edits, units, done, total, next } = page;
	const { averageScore, series, mode, counted } = detail;
	const minutes = mode === "anime" ? (usualMinutes(units) ?? item?.minutes ?? null) : null;
	const left = total === null ? null : Math.max(0, total - done - units.filter((unit) => unit.skipped).length);
	const going = done > 0 && left !== null && left > 0;
	const time = minutes !== null && total !== null ? minutes * (going ? left : total) : null;
	const kind = counted === "special" ? "episode" : counted;

	// Functions
	function standing(): string {
		if (left === 0) return t("series.primary.finished");
		if (done === 0) return t("series.progress.none", { mode });
		if (!next) return t("series.primary.upToDate");
		return left === null ? t(`library.editor.done.${kind}`) : t("series.progress.left", { kind, count: left });
	}

	return (
		<section aria-label={t("series.progress.title")} className={cn(CARD, "@container px-5 pt-5 pb-3.5")}>
			<div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-5">
				<div className="flex min-w-0 flex-col gap-1.5">
					<p role="status" className={EYEBROW}>
						{standing()}
					</p>
					<div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
						<QuickCount page={page} />
						<button type="button" data-progress-edit onClick={onEdit} className={cn(FOCUS_RING, PILL, "h-9 bg-transparent px-4 text-[13.5px]")}>
							<PencilSimpleIcon aria-hidden weight="bold" className="size-4" />
							{t("series.progress.edit")}
						</button>
					</div>
				</div>
				<dl className="m-0 flex flex-wrap items-start gap-x-9 gap-y-5">
					{time !== null && <Fact label={t(going ? "series.progress.time" : "series.watchTime")}>{longText(Math.round(time), t)}</Fact>}
					{mode === "manga" && series.volumes !== null && <Fact label={t("series.tab.volumes")}>{series.volumes}</Fact>}
					{averageScore !== null && (
						<Fact label={t("series.progress.anilist")}>
							<CountUp value={averageScore / 10} />
							<span className="font-sans text-[13px] font-medium text-muted-foreground">/ 10</span>
						</Fact>
					)}
					{item && (
						<Fact label={t("library.score.label")}>
							<StarScore plain title={series.title} score={item.score} onChange={(score): void => edits.setScore(item, score)} className="-ml-1.5 w-40" />
							{item.score !== null && <span aria-hidden>{intl.formatNumber(item.score)}</span>}
						</Fact>
					)}
				</dl>
			</div>
			<div className="mt-3">
				<ProgressTrack page={page} />
			</div>
		</section>
	);
}
