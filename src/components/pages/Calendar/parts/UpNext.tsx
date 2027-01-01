import { leftText, tagOf, whenText } from "@/components/pages/Following/utils/agenda.ts";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { delayText } from "../utils/delays.ts";
import { TimerIcon } from "@phosphor-icons/react";
import CalendarPanel from "./CalendarPanel.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { itemKey } from "../utils/shown.ts";
import SeriesLink from "./SeriesLink.tsx";

import type { CalendarItem, GroupDelay } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const SHOWN = 5;
/** The fastest groups that stand under a series. */
const GROUPS = 2;

type UpNextProps = {
	mode: Mode;
	now: number;
	items: ReadonlyArray<CalendarItem>;
	/** The fastest group first. */
	delays: ReadonlyArray<GroupDelay>;
	onOpen: (series: SeriesCard) => void;
	opening: string | null;
};

/**
 * The next five that are the user's, with how long until each, and how long its groups take after that. One for each series.
 *
 * @example
 * ```tsx
 * <UpNext mode="anime" now={now} items={items} delays={delays} onOpen={open} opening={opening} />
 * ```
 */
export default function UpNext({ mode, now, items, delays, onOpen, opening }: UpNextProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;

	// Constants
	const coming = items.filter(({ next }) => next.at > now);
	const first = coming.filter(({ series }, index) => coming.findIndex((one) => one.series.seriesId === series.seriesId) === index).slice(0, SHOWN);
	const groupsOf = ({ seriesId }: SeriesCard): Array<GroupDelay> =>
		seriesId === null ? [] : delays.filter(({ seriesIds }) => seriesIds.includes(seriesId)).slice(0, GROUPS);

	return (
		<CalendarPanel id="calendar-next" icon={TimerIcon} title={t("calendar.next")}>
			{first.length === 0 && <p className="mt-3 text-[13.5px] text-muted-foreground">{t("calendar.hero.nothing.body")}</p>}
			<ol className="m-0 mt-3 grid list-none grid-cols-[repeat(auto-fill,minmax(min(17rem,100%),1fr))] gap-x-4 gap-y-1 p-0">
				{first.map((item, index) => {
					const { series, next } = item;
					return (
						<li key={itemKey(item)} className="min-w-0">
							<SeriesLink
								series={series}
								onOpen={onOpen}
								opening={opening}
								className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-3.5 rounded-2xl p-2 transition-colors hover:bg-foreground/5"
							>
								<ShelfPicture item={series} className="h-16 w-11.5 shrink-0 rounded-[10px] ring-1 ring-foreground/10" />
								<span className="min-w-0 flex-1">
									<span className="block truncate text-[14px] leading-snug font-semibold">{series.title}</span>
									<span
										role="timer"
										className={cn("block truncate font-heading text-[19px] leading-tight font-bold tabular-nums", index === 0 && "text-primary")}
									>
										{leftText(next, words, now)}
									</span>
									<span className="block truncate text-[12.5px] text-muted-foreground tabular-nums">
										{[whenText(next, words, now), tagOf(next, mode)].filter(Boolean).join(" · ")}
									</span>
									{/* One line: a second group shows only when it fits whole. */}
									<span className="mt-1.5 flex h-5.5 flex-wrap gap-x-1.5 gap-y-2 overflow-hidden empty:hidden">
										{groupsOf(series).map(({ name, medianMin }) => (
											<span
												key={name}
												className="flex h-5.5 max-w-full min-w-0 items-center gap-1 rounded-full bg-foreground/6 px-2 text-[12px] text-foreground/75 tabular-nums"
											>
												<span className="truncate">{name}</span>
												<span className="shrink-0">+{delayText(medianMin, intl)}</span>
											</span>
										))}
									</span>
								</span>
							</SeriesLink>
						</li>
					);
				})}
			</ol>
		</CalendarPanel>
	);
}
