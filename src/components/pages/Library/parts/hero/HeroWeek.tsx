import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { InkAccent } from "@/components/ui/cards/ink/index.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { shelfPath } from "../../utils/shelf.ts";
import { rateText, unitName } from "../../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { Link } from "react-router";

import type { Arrival, WeekDay } from "../../utils/week.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Goal } from "../../utils/finish.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type HeroWeekProps = {
	mode: Mode;
	/** Everything with a date, also after this week. */
	arrivals: ReadonlyArray<Arrival>;
	/** The series to finish by a date. Never empty together with `arrivals`. */
	goals: ReadonlyArray<Goal>;
	week: ReadonlyArray<WeekDay>;
	/** The day that is picked in the water. */
	day: WeekDay | null;
};

/** The lines there is room for. */
const LINES = 3;
/** Of them, for the series to finish by a date. They also get what the others leave. */
const DUE_LINES = 2;

/** How many series are to be finished, on the day that is picked or at all. */
function GoalsTitle({ count, day }: { count: number; day: WeekDay | null }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	return (
		<>
			<span className="block">{t("library.week.goals", { count })}</span>
			<InkAccent>{day ? t("library.week.goals.on", { when: intl.formatDate(day.at, { weekday: "long" }) }) : t("library.week.goals.any")}</InkAccent>
		</>
	);
}

type WeekTitleProps = {
	mode: Mode;
	day: WeekDay | null;
	/** How many come out on that day, or this week. */
	count: number;
	first: Arrival | undefined;
	/** The first one comes out this week. */
	near: boolean;
};

/** How many come out, and when the first one does. */
function WeekTitle({ mode, day, count, first, near }: WeekTitleProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const today = first !== undefined && new Date(first.at).toDateString() === new Date().toDateString();
	const next = today ? "library.week.nextToday" : near ? "library.week.next" : "library.week.later";
	const when = first ? intl.formatDate(first.at, near ? { weekday: "long" } : { day: "numeric", month: "long" }) : "";

	return (
		<>
			<span className="block">{t("library.week.count", { mode, count })}</span>
			<InkAccent>{t(day ? (today ? "library.week.onToday" : "library.week.on") : next, { when })}</InkAccent>
		</>
	);
}

/**
 * *This week* in words: how many come out, when the next one does, and which ones they are. The series to finish by a date stand first, and have the
 * title to themselves when nothing comes out.
 *
 * @example
 * ```tsx
 * <HeroWeek mode="anime" arrivals={arrivals} goals={goals} week={week} day={null} />
 * ```
 */
export default function HeroWeek({ mode, arrivals, goals, week, day }: HeroWeekProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const soon = week.flatMap((one) => one.arrivals);
	const listed = day ? day.arrivals : soon.length > 0 ? soon : arrivals;
	const [first] = listed;
	const due = day ? day.goals : goals;
	const dueLines = due.slice(0, Math.max(DUE_LINES, LINES - listed.length));
	const lines = listed.slice(0, LINES - dueLines.length);
	const onlyGoals = listed.length === 0 && due.length > 0;
	const near = soon.length > 0;
	const listedCount = day ? day.arrivals.length : soon.length;

	// Functions
	function goalText({ by, finish }: Goal): string {
		const date = intl.formatDate(by, { day: "numeric", month: "short" });
		if (finish.days <= 0) return t("library.finish.late", { when: date });
		return [finish.left > 0 && rateText(finish, finish.days, t), t("library.finish.by", { when: date })].filter(Boolean).join(" · ");
	}

	function renderLine(item: LibraryItem, about: string): ReactNode {
		return (
			<Link
				to={shelfPath(item)}
				className={cn(
					FOCUS_RING,
					"flex h-9.5 items-center gap-2.5 rounded-full border border-border/70 bg-card/90 pr-4 pl-1.5 text-[13.5px] transition-colors hover:border-foreground/30 hover:bg-card",
				)}
			>
				<ShelfPicture item={item} className="size-7 shrink-0 rounded-full" />
				<span className="min-w-0 flex-1 truncate font-semibold">{item.title}</span>
				<span className="shrink-0 text-foreground/80 tabular-nums">{about}</span>
			</Link>
		);
	}

	return (
		<section aria-label={t("library.hero.view.week")}>
			<InkHeroCopy
				titleAs="h2"
				descriptionOnMobile
				eyebrow={t("library.hero.view.week")}
				title={onlyGoals ? <GoalsTitle count={due.length} day={day} /> : <WeekTitle mode={mode} day={day} count={listedCount} first={first} near={near} />}
			/>
			<ul className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
				{dueLines.map((goal) => (
					<li key={`goal-${goal.item.seriesId}`} data-goal>
						{renderLine(goal.item, goalText(goal))}
					</li>
				))}
				{lines.map(({ item, at, unit }) => (
					<li key={item.seriesId}>
						{renderLine(
							item,
							`${unitName({ kind: mode === "anime" ? "episode" : "chapter", number: unit }, t)} · ${intl.formatDate(at, near ? { weekday: "short", hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short" })}`,
						)}
					</li>
				))}
			</ul>
		</section>
	);
}
