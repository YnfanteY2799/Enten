import { dayMark, hourText, leftText, startOfDay, tagOf } from "@/components/pages/Following/utils/agenda.ts";
import DitherProgress from "@/components/pages/Downloads/parts/DitherProgress.tsx";
import StateMark from "@/components/pages/Following/parts/StateMark.tsx";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { itemKey } from "../utils/shown.ts";
import SeriesLink from "./SeriesLink.tsx";

import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { CalendarItem } from "@/api/Rules/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type TodayHeroProps = {
	mode: Mode;
	now: number;
	/** What is the user's from today on. `undefined` until it is known. */
	items: ReadonlyArray<CalendarItem> | undefined;
	onOpen: (series: SeriesCard) => void;
	opening: string | null;
};

/** The koi's water starts a little over the surface, so a back can break it. */
const KOI_OVER = 20;
/** How many of today have room in the strip, one when it is narrow. The rest is counted. */
const NAMED = 2;

/**
 * The strip on top of the Calendar: today, what is on, and how far the day is. Each dot on the line of the day is one of today's.
 *
 * Trap: one height whatever there is today.
 *
 * @example
 * ```tsx
 * <TodayHero mode="anime" now={now} items={items} onOpen={open} opening={opening} />
 * ```
 */
export default function TodayHero({ mode, now, items, onOpen, opening }: TodayHeroProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { anchorRef, stage } = useSkyStage();

	// Constants
	const { t, intl } = words;
	const [start, end] = [startOfDay(now), startOfDay(now, 1)];
	const today = (items ?? []).filter(({ next }) => next.at < end);
	const next = items?.find((one) => one.next.at > now);
	// What is still to come goes first: what was on is in the days below.
	const named = [...today].sort((a, b) => Number(a.next.at <= now) - Number(b.next.at <= now)).slice(0, NAMED);
	const placeOf = (at: number): number => Math.min(1, Math.max(0, (at - start) / (end - start)));
	const edge = (at: number): string => intl.formatTime(at, { hour: "2-digit" });

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	return (
		<InkCard
			scene="calm"
			koiPalette="auto"
			renderSky={renderSky}
			className="mb-0 max-md:mb-0"
			cardClassName="@container rounded-3xl p-0"
			pond={stage === null ? undefined : { top: stage.horizon - KOI_OVER, height: stage.height - stage.horizon + KOI_OVER, surface: KOI_OVER }}
		>
			<InkTextWash />
			<div data-calendar-hero className="relative flex min-h-24 items-center gap-x-6 gap-y-4 py-3.5 pr-14 pl-5 @max-[40rem]:flex-wrap">
				<div ref={anchorRef} className="flex min-w-0 shrink-0 items-center gap-4 @max-[30rem]:shrink">
					<span aria-hidden className={cn(SMALL_TEXT_WASH, "font-heading text-[40px] leading-none font-bold text-primary")}>
						{dayMark(now)}
					</span>
					<div className="min-w-0">
						<p className={cn(SMALL_TEXT_WASH, "text-[12.5px] font-medium text-foreground/75 first-letter:uppercase")}>
							{intl.formatDate(now, { weekday: "long", day: "numeric", month: "long" })}
						</p>
						<h2 className={cn(SMALL_TEXT_WASH, "mt-1 font-heading text-[21px] leading-tight font-bold")}>
							{items ? t("calendar.hero.today", { mode, count: today.length }) : " "}
						</h2>
						{items && (
							<p className={cn(SMALL_TEXT_WASH, "mt-0.5 text-[13px] font-semibold text-primary tabular-nums")}>
								{next ? t("calendar.hero.next", { left: leftText(next.next, words, now) }) : t("calendar.hero.nothing")}
							</p>
						)}
					</div>
				</div>
				{named.length > 0 && (
					<ul data-sky-aside className="m-0 flex min-w-0 list-none items-center gap-2 p-0 @max-[40rem]:order-last @max-[40rem]:w-full">
						{named.map((one, index) => (
							<li key={itemKey(one)} className={cn("w-62 min-w-0 shrink", index > 0 && "@max-[56rem]:hidden")}>
								<SeriesLink
									onOpen={onOpen}
									opening={opening}
									series={one.series}
									className={cn(
										"flex h-16 w-full items-center gap-3 rounded-[18px] border bg-card/92 px-2.5 transition-colors hover:border-foreground/30",
										one === next ? "border-primary/60" : "border-border/70",
									)}
								>
									<ShelfPicture item={one.series} className="h-12 w-8.5 shrink-0 rounded-lg" />
									<span className="min-w-0 flex-1">
										<span className="block truncate text-[13.5px] font-semibold">{one.series.title}</span>
										<span className="mt-0.5 flex items-center gap-2 text-[12.5px] text-foreground/75 tabular-nums">
											<span className="truncate">{[hourText(one.next, words, now), tagOf(one.next, mode)].filter(Boolean).join(" · ")}</span>
											<StateMark mode={mode} state={one.state} />
										</span>
									</span>
								</SeriesLink>
							</li>
						))}
						{today.length > NAMED && (
							<li className={cn(SMALL_TEXT_WASH, "shrink-0 text-[13px] font-medium text-foreground/80 tabular-nums @max-[56rem]:hidden")}>
								<span aria-hidden>+{today.length - NAMED}</span>
								<span className="sr-only">{t("calendar.hero.more", { count: today.length - NAMED })}</span>
							</li>
						)}
					</ul>
				)}
				<div className={cn(SMALL_TEXT_WASH, "ml-auto w-48 shrink-0 @max-[56rem]:w-36")}>
					<div className="relative">
						<DitherProgress motion="still" fraction={placeOf(now)} label={t("calendar.hero.day")} className="text-primary" />
						{today.map((one) => (
							<span
								aria-hidden
								key={itemKey(one)}
								style={{ left: `${String(placeOf(one.next.at) * 100)}%` }}
								className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-2 ring-card"
							/>
						))}
					</div>
					<div aria-hidden className="mt-1.5 flex justify-between text-[12px] font-medium text-foreground/75 tabular-nums">
						<span>{edge(start)}</span>
						<span className="text-foreground">{intl.formatTime(now, { hour: "numeric", minute: "2-digit" })}</span>
						<span>{edge(end)}</span>
					</div>
				</div>
			</div>
		</InkCard>
	);
}
