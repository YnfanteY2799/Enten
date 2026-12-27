import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { InkAccent } from "@/components/ui/cards/ink/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { shelfPath } from "../../utils/shelf.ts";
import { unitName } from "../../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { Link } from "react-router";

import type { Arrival, WeekDay } from "../../utils/week.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type HeroWeekProps = {
	mode: Mode;
	/** Everything with a date, also after this week. Never empty. */
	arrivals: ReadonlyArray<Arrival>;
	week: ReadonlyArray<WeekDay>;
	/** The day that is picked in the water. */
	day: WeekDay | null;
};

/** The lines there is room for. */
const LINES = 3;

/**
 * *This week* in words: how many come out, when the next one does, and which ones they are.
 *
 * @example
 * ```tsx
 * <HeroWeek mode="anime" arrivals={arrivals} week={week} day={null} />
 * ```
 */
export default function HeroWeek({ mode, arrivals, week, day }: HeroWeekProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const soon = week.flatMap((one) => one.arrivals);
	const listed = day ? day.arrivals : soon.length > 0 ? soon : arrivals;
	const [first] = listed;
	const lines = listed.slice(0, LINES);
	const near = soon.length > 0;
	const today = first !== undefined && new Date(first.at).toDateString() === new Date().toDateString();
	const next = today ? "library.week.nextToday" : near ? "library.week.next" : "library.week.later";
	const when = first ? intl.formatDate(first.at, near ? { weekday: "long" } : { day: "numeric", month: "long" }) : "";

	return (
		<section aria-label={t("library.hero.view.week")}>
			<InkHeroCopy
				titleAs="h2"
				descriptionOnMobile
				eyebrow={t("library.hero.view.week")}
				title={
					<>
						<span className="block">{t("library.week.count", { mode, count: day ? day.arrivals.length : soon.length })}</span>
						<InkAccent>{t(day ? (today ? "library.week.onToday" : "library.week.on") : next, { when })}</InkAccent>
					</>
				}
			/>
			<ul className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
				{lines.map(({ item, at, unit }) => (
					<li key={item.seriesId}>
						<Link
							to={shelfPath(item)}
							className={cn(
								FOCUS_RING,
								"flex h-9.5 items-center gap-2.5 rounded-full border border-border/70 bg-card/90 pr-4 pl-1.5 text-[13.5px] transition-colors hover:border-foreground/30 hover:bg-card",
							)}
						>
							<ShelfPicture item={item} className="size-7 shrink-0 rounded-full" />
							<span className="min-w-0 flex-1 truncate font-semibold">{item.title}</span>
							<span className="shrink-0 text-foreground/80 tabular-nums">
								{unitName({ kind: mode === "anime" ? "episode" : "chapter", number: unit }, t)}
								{" · "}
								{intl.formatDate(at, near ? { weekday: "short", hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short" })}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</section>
	);
}
