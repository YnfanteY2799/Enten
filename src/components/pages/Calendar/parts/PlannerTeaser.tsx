import { ArrowRightIcon, CompassIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { planSpan, startOf } from "../utils/planner.ts";
import usePlanner from "../utils/usePlanner.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { Link } from "react-router";

import type { ReactNode } from "react";

/**
 * How far the planner of the season is, and the way to it.
 *
 * @example
 * ```tsx
 * <PlannerTeaser now={now} />
 * ```
 */
export default function PlannerTeaser({ now }: { now: number }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();
	const span = planSpan(now);
	const { series, counts, isRead } = usePlanner(span);

	// Constants
	const start = startOf(series ?? [], span, now);
	const isOpen = counts.keep + counts.maybe > 0;

	return (
		<Link
			to="/Calendar/Planner"
			className={cn(
				FOCUS_RING,
				"group/planner block min-w-0 rounded-3xl border border-primary/20 bg-[linear-gradient(135deg,color-mix(in_oklab,var(--primary)_14%,var(--card)),var(--card))] p-5 transition-colors hover:border-primary/45",
			)}
		>
			<span className="flex items-center gap-2 pr-7 text-[12px] font-semibold tracking-[0.14em] text-primary uppercase">
				<CompassIcon aria-hidden weight="bold" className="size-4 shrink-0" />
				{/* In the column beside the days the season goes under the name, whole. */}
				<span className="flex min-w-0 flex-wrap gap-x-1.5">
					<span>{t("planner.title")} ·</span>
					<span>{t(`home.widget.season.${span.season}`, { year: String(span.year) })}</span>
				</span>
			</span>
			<span className="mt-2 block font-heading text-[22px] leading-tight font-bold tabular-nums">
				{isOpen ? t("planner.counts", counts) : isRead ? t("planner.none") : "\u00a0"}
			</span>
			<span className="mt-1.5 block text-[13px] leading-snug text-pretty text-muted-foreground">
				{start !== null && `${t("home.widget.season.starts", { when: intl.formatDate(start, { day: "numeric", month: "short" }) })}. `}
				{t("planner.about")}
			</span>
			<span className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] font-semibold group-hover/planner:underline group-hover/planner:underline-offset-4">
				{t("planner.open")}
				<ArrowRightIcon aria-hidden weight="bold" className="size-3.5" />
			</span>
		</Link>
	);
}
