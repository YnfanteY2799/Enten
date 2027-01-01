import { leftText, tagOf, whenText } from "@/components/pages/Following/utils/agenda.ts";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { itemKey } from "../utils/shown.ts";
import SeriesLink from "./SeriesLink.tsx";

import type { CalendarItem } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const SHOWN = 5;

type UpNextProps = { mode: Mode; now: number; items: ReadonlyArray<CalendarItem>; onOpen: (series: SeriesCard) => void; opening: string | null };

/**
 * The next five that are the user's, with how long until each. One for each series.
 *
 * @example
 * ```tsx
 * <UpNext mode="anime" now={now} items={items} onOpen={open} opening={opening} />
 * ```
 */
export default function UpNext({ mode, now, items, onOpen, opening }: UpNextProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t } = words;

	// Constants
	const coming = items.filter(({ next }) => next.at > now);
	const first = coming.filter(({ series }, index) => coming.findIndex((one) => one.series.seriesId === series.seriesId) === index).slice(0, SHOWN);

	if (first.length === 0) return null;
	return (
		<section data-up-next aria-labelledby="calendar-next">
			<h2 id="calendar-next" className="flex items-baseline gap-2.5 font-heading text-[21px] font-bold">
				{t("calendar.next")}
				<span aria-hidden className="text-[15px] text-primary">
					次
				</span>
			</h2>
			<ol className="m-0 mt-4 grid list-none grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3 p-0">
				{first.map((item) => {
					const { series, next } = item;
					return (
						<li key={itemKey(item)}>
							<SeriesLink
								series={series}
								onOpen={onOpen}
								opening={opening}
								className="flex w-full items-center gap-4 rounded-[22px] border border-border/60 bg-card/70 p-3 transition-colors hover:border-foreground/30"
							>
								<ShelfPicture item={series} className="h-21 w-14.5 shrink-0 rounded-[12px] ring-1 ring-foreground/10" />
								<span className="min-w-0 flex-1">
									<span className="block truncate text-[14px] font-semibold">{series.title}</span>
									<span role="timer" className="block truncate font-heading text-[21px] leading-tight font-bold text-primary tabular-nums">
										{leftText(next, words, now)}
									</span>
									<span className="block truncate text-[13px] text-foreground/75 tabular-nums">
										{[whenText(next, words, now), tagOf(next, mode)].filter(Boolean).join(" · ")}
									</span>
								</span>
							</SeriesLink>
						</li>
					);
				})}
			</ol>
		</section>
	);
}
