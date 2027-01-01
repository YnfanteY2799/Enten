import { dayMark, startOfDay, weekStart } from "@/components/pages/Following/utils/agenda.ts";
import EntryCard, { type EntryActions } from "./EntryCard.tsx";
import { unitTag } from "@/components/pages/Home/utils/words.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { byWeekday, type SeasonCard } from "../utils/shown.ts";

import type { SeasonSeries } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

type SeasonDaysProps = EntryActions & {
	now: number;
	list: ReadonlyArray<SeasonSeries>;
	/** Series with a rule that is on, by `seriesKey`. */
	followed: ReadonlySet<string>;
};

/**
 * The series of a season under the weekday they air on, with the day their last episode is out.
 *
 * @example
 * ```tsx
 * <SeasonDays now={now} list={series} followed={followed} follow={follow} onOpen={open} opening={opening} />
 * ```
 */
export default function SeasonDays({ now, list, followed, ...actions }: SeasonDaysProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const monday = weekStart(now);

	// Functions
	function lineOf({ series: { nextAiring, episodes, starts }, at, end }: SeasonCard): string {
		const day = (time: number): string => intl.formatDate(time, { day: "numeric", month: "short" });
		const count = nextAiring
			? `${unitTag(nextAiring.unit, "anime")}${episodes ? `/${String(episodes)}` : ""}`
			: episodes
				? t("calendar.season.episodes", { count: episodes })
				: null;
		const when =
			nextAiring && nextAiring.unit === 1
				? t("calendar.season.starts", { when: day(nextAiring.at) })
				: end !== null
					? t(end < now ? "calendar.season.ended" : "calendar.season.ends", { when: day(end) })
					: !nextAiring && at !== null && starts && at > now
						? t("calendar.season.starts", { when: day(at) })
						: null;
		return [count, when].filter(Boolean).join(" · ");
	}

	return (
		<div data-season-days className="flex flex-col gap-9">
			{byWeekday(list).map(({ day, cards }) => {
				const at = day === null ? null : startOfDay(monday, day);
				return (
					<section key={String(day)} aria-labelledby={`season-day-${String(day)}`}>
						<h3 id={`season-day-${String(day)}`} className="flex items-baseline gap-3 border-b border-border/60 pb-2.5">
							<span aria-hidden className="font-heading text-[26px] leading-none font-bold text-primary">
								{at === null ? "？" : dayMark(at)}
							</span>
							<span className="font-heading text-[19px] font-bold first-letter:uppercase">
								{at === null ? t("calendar.season.noDay") : intl.formatDate(at, { weekday: "long" })}
							</span>
							<span className="text-[13.5px] text-muted-foreground tabular-nums">{t("calendar.season.count", { count: cards.length })}</span>
						</h3>
						<ul className="m-0 mt-4 grid list-none grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-4 gap-y-6 p-0">
							{cards.map((card) => (
								<li key={seriesKey(card.series)} className="min-w-0">
									<EntryCard
										{...actions}
										next={null}
										line={lineOf(card)}
										series={card.series}
										followed={followed.has(seriesKey(card.series))}
										corner={card.at !== null && card.hour ? intl.formatTime(card.at, { hour: "2-digit", minute: "2-digit" }) : null}
									/>
								</li>
							))}
						</ul>
					</section>
				);
			})}
		</div>
	);
}
