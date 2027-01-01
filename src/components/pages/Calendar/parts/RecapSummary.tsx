import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { ChartBarIcon, CompassIcon } from "@phosphor-icons/react";
import { seasonAt } from "@/components/pages/Home/utils/season.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { planSpan } from "../utils/planner.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { SeasonSpan } from "@/components/pages/Home/utils/season.ts";
import type { Outcome, RecapTally } from "../utils/useRecap.ts";
import type { ReactNode } from "react";

/** Said after what is finished, when there is some. */
const SAID: ReadonlyArray<Outcome> = ["current", "behind", "paused", "dropped", "notStarted", "notAdded"];
const LINK =
	"flex min-h-10 items-center justify-center gap-2 rounded-full border border-border px-4 text-[13.5px] font-semibold transition-colors hover:bg-foreground/5";

/** A number stays on the line of its word. */
const unbroken = (text: string): string => text.replace(/ /g, "\u00a0");

type RecapSummaryProps = { tally: RecapTally; span: SeasonSpan; now: number };

/**
 * The season in one look: how much of it was finished, what it took, the best of it, and the way to the next one.
 *
 * Trap: how much of what was kept was finished says nothing while the season goes on, so then it is not said.
 *
 * @example
 * ```tsx
 * <RecapSummary tally={tally} span={span} now={now} />
 * ```
 */
export default function RecapSummary({ tally, span, now }: RecapSummaryProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { total, counts, episodes, hours, best, kept } = tally;
	const nameOf = ({ season, year }: SeasonSpan): string => t(`home.widget.season.${season}`, { year: String(year) });
	const isOver = span.end <= seasonAt(now).start;
	const rest = SAID.flatMap((one) => (counts[one] > 0 ? [t(`recap.count.${one}`, { count: counts[one] })] : []));
	const took = episodes > 0 ? [t("calendar.season.episodes", { count: episodes }), t("recap.hours", { hours })] : [];

	return (
		<aside aria-label={t("recap.summary")} className="flex flex-col gap-4 self-start @4xl:sticky @4xl:top-6 @4xl:col-start-2 @4xl:row-start-1">
			{total > 0 && (
				<section className="relative isolate overflow-hidden rounded-3xl border border-primary/25 bg-[linear-gradient(135deg,color-mix(in_oklab,var(--primary)_24%,var(--card)),var(--card))] p-5">
					<span aria-hidden className="absolute -right-3 -bottom-8 -z-10 font-heading text-[130px] leading-none font-bold text-primary/20">
						{span.mark}
					</span>
					<p className="text-[12px] font-semibold tracking-[0.14em] uppercase">{nameOf(span)}</p>
					<p className="mt-2 font-heading text-[36px] leading-none font-bold tabular-nums">{t("recap.finished", { done: counts.finished, total })}</p>
					<p className="mt-2 text-[13.5px] leading-snug text-pretty tabular-nums">{[t("recap.finished.word"), ...rest.map(unbroken)].join(" · ")}</p>
					{took.length > 0 && <p className="mt-1 text-[13.5px] leading-snug tabular-nums">{took.join(" · ")}</p>}
					{best && <p className="mt-3 text-[13px] leading-snug text-pretty">{t("recap.best", { name: best.title, score: intl.formatNumber(best.score) })}</p>}
					{isOver && kept !== null && (
						<p className="mt-1 text-[13px] leading-snug tabular-nums">{t("recap.kept", { share: intl.formatNumber(kept, { style: "percent" }) })}</p>
					)}
				</section>
			)}
			<section aria-labelledby="recap-next" className="rounded-3xl border border-border/60 bg-card/70 p-5">
				<h2 id="recap-next" className="font-heading text-[19px] font-bold">
					{t("recap.next")}
				</h2>
				<div className="mt-3.5 grid gap-2 @lg:grid-cols-2 @4xl:grid-cols-1">
					<Link to="/Calendar/Planner" className={cn(FOCUS_RING, LINK)}>
						<CompassIcon aria-hidden weight="bold" className="size-4" />
						{t("recap.next.plan", { season: nameOf(planSpan(now)) })}
					</Link>
					<Link to="/Stats" className={cn(FOCUS_RING, LINK, "border-transparent")}>
						<ChartBarIcon aria-hidden weight="bold" className="size-4" />
						{t("recap.next.stats")}
					</Link>
				</div>
			</section>
		</aside>
	);
}
