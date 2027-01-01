import { dayMark, daysOf, hourText, isLate, leftText, startOfDay, tagOf } from "@/components/pages/Following/utils/agenda.ts";
import EntryCard, { type EntryActions } from "./EntryCard.tsx";
import StateMark from "@/components/pages/Following/parts/StateMark.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { itemKey, outOf } from "../utils/shown.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type WeekGridProps = EntryActions & { mode: Mode; now: number; start: number; items: ReadonlyArray<CalendarItem> };

/**
 * A week in seven columns, Monday first. Where there is no room for them the days go under each other, and the empty ones are left out.
 *
 * @example
 * ```tsx
 * <WeekGrid mode="anime" now={now} start={start} items={items} follow={follow} onOpen={open} opening={opening} />
 * ```
 */
export default function WeekGrid({ mode, now, start, items, ...actions }: WeekGridProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;

	// Constants
	const today = startOfDay(now);

	return (
		<div data-week-grid className="@container">
			<ol className="m-0 grid list-none gap-x-2 gap-y-6 p-0 @4xl:min-h-80 @4xl:grid-cols-7">
				{daysOf(items, start).map(({ start: at, items: entries }) => {
					const isToday = at === today;
					return (
						<li
							key={at}
							aria-current={isToday ? "date" : undefined}
							className={cn("min-w-0 rounded-[22px] p-2", isToday && "bg-primary/8", entries.length === 0 && "@max-4xl:hidden")}
						>
							<h3 className={cn("flex items-baseline gap-2 px-1 pb-3", isToday && "text-primary")}>
								<span aria-hidden className={cn("font-heading text-[22px] leading-none font-bold", !isToday && "text-foreground/75")}>
									{dayMark(at)}
								</span>
								<span className="truncate text-[13.5px] font-semibold first-letter:uppercase">{intl.formatDate(at, { weekday: "short" })}</span>
								<span className={cn("ml-auto text-[13.5px] tabular-nums", !isToday && "text-muted-foreground")}>{intl.formatDate(at, { day: "numeric" })}</span>
							</h3>
							{entries.length > 0 ? (
								<ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-x-3 gap-y-5 p-0 @4xl:grid-cols-1">
									{entries.map((item) => {
										const { series, next, state, followed } = item;
										const coming = next.at > now;
										return (
											<li key={itemKey(item)} className="min-w-0">
												<EntryCard
													{...actions}
													next={next}
													series={series}
													followed={followed}
													past={!coming && !isLate(next, now) && state !== "waiting"}
													corner={isLate(next, now) ? null : hourText({ ...next, about: false }, words, now)}
													about={next.about}
													line={
														<>
															{outOf(tagOf(next, mode), item)}
															{isLate(next, now) ? (
																t("time.anyTime")
															) : coming ? (
																<span className="font-medium text-primary">{t("following.in", { left: leftText(next, words, now) })}</span>
															) : (
																<StateMark mode={mode} state={state} />
															)}
														</>
													}
												/>
											</li>
										);
									})}
								</ul>
							) : (
								<p className="grid h-28 place-items-center rounded-[16px] border border-dashed border-border px-2 text-center text-[13px] text-muted-foreground">
									{t("following.week.nothing", { mode })}
								</p>
							)}
						</li>
					);
				})}
			</ol>
		</div>
	);
}
