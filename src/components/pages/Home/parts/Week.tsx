import { itemKey, itemPath, unitTag } from "../utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { ROW_PAPER } from "../utils/looks.ts";
import { weekOf, type WeekItem } from "../utils/week.ts";
import { Arrive } from "./Entrance.tsx";
import SeriesRow from "./SeriesRow.tsx";
import { Link } from "react-router";
import Cover from "./Cover.tsx";

import type { HomeBlockItem, HomeBlockType } from "@/api/Home/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type WeekProps = { mode: Mode; type: HomeBlockType; items: ReadonlyArray<HomeBlockItem> };

/** How many of a day have a picture. The others are their name alone, or a full day makes the whole week tall. */
const PICTURED = 2;

/** A series on its day. The dot is filled in once it is out and a ring while it is still to come, as on the timeline. */
function Entry({ mode, entry: { item, at }, bare }: { mode: Mode; entry: WeekItem; bare: boolean }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { note } = item;
	const unit = note?.kind === "airs" || note?.kind === "released" ? note.unit : null;
	const time = intl.formatTime(at, { hour: "2-digit", minute: "2-digit" });
	const when = note?.kind === "airs" && note.about ? t("time.about", { when: time }) : time;
	const out = at <= Date.now();

	return (
		<Link
			to={itemPath(item)}
			className={cn(FOCUS_RING, "group/card flex min-w-0 items-center gap-3 rounded-(--pic,12px) @3xl:flex-col @3xl:items-stretch @3xl:gap-1.5")}
		>
			{!bare && (
				<span className="block w-16 shrink-0 overflow-hidden rounded-(--pic,12px) ring-1 ring-foreground/10 @3xl:w-full">
					<Cover
						item={item}
						className="aspect-4/3 w-full transition-transform duration-500 ease-out group-hover/card:scale-[1.035] motion-reduce:transition-none"
					/>
				</span>
			)}
			<span className="min-w-0 @3xl:px-0.5">
				<span title={item.title} className="line-clamp-2 text-[13px] leading-snug font-semibold text-foreground">
					{item.title}
				</span>
				<span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted-foreground tabular-nums">
					<span aria-hidden className={cn("size-2 shrink-0 rounded-full", out ? "bg-primary" : "ring-[1.5px] ring-primary ring-inset")} />
					<span className="truncate">{[unit !== null && unitTag(unit, mode), when].filter(Boolean).join(" · ")}</span>
				</span>
			</span>
		</Link>
	);
}

/**
 * Seven days side by side, each release under its own, today lit. Where there is no room for columns the days go under each other, and the
 * empty ones are left out. What falls outside the seven follows as lines.
 *
 * @example
 * ```tsx
 * <Week mode="anime" type="followed_week" items={items} />
 * ```
 */
export default function Week({ mode, type, items }: WeekProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { days, others } = weekOf(items);

	return (
		<div className="flex flex-col gap-3">
			<ol className="m-0 grid list-none gap-2 p-0 @3xl:min-h-58 @3xl:grid-cols-7">
				{days.map(({ start, today, items: entries }) => (
					<li
						key={start}
						aria-current={today ? "date" : undefined}
						className={cn(
							"flex min-w-0 gap-3 rounded-(--pic,18px) border p-2.5 @3xl:flex-col",
							today ? "border-primary/45 bg-primary/10" : "border-border/50 bg-card/60 dark:bg-card/45",
							entries.length === 0 && !today && "@max-3xl:hidden",
						)}
					>
						<time
							dateTime={new Date(start).toLocaleDateString("sv")}
							className={cn("flex w-12 shrink-0 flex-col px-0.5 @3xl:w-auto @3xl:flex-row @3xl:items-baseline @3xl:justify-between", today && "text-primary")}
						>
							<span className={cn("text-[12px] font-semibold first-letter:uppercase", !today && "text-muted-foreground")}>
								{today ? intl.formatRelativeTime(0, "day", { numeric: "auto" }) : intl.formatDate(start, { weekday: "short" })}
							</span>
							<span className="font-heading text-[20px] leading-none font-bold tabular-nums">{intl.formatDate(start, { day: "numeric" })}</span>
						</time>
						{entries.length > 0 && (
							<ul className="m-0 flex min-w-0 flex-1 list-none flex-col gap-3 p-0">
								{entries.map((entry, index) => (
									<Arrive key={itemKey(entry.item)} className="min-w-0">
										<Entry mode={mode} entry={entry} bare={index >= PICTURED} />
									</Arrive>
								))}
							</ul>
						)}
					</li>
				))}
			</ol>
			{others.length > 0 && (
				<ul aria-label={t("home.week.others")} className={cn(ROW_PAPER, "m-0 list-none")}>
					{others.map((item, index) => (
						<SeriesRow key={itemKey(item)} mode={mode} type={type} item={item} index={index} />
					))}
				</ul>
			)}
		</div>
	);
}
