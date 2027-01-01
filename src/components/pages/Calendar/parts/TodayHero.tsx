import { dayMark, hourText, leftText, startOfDay, tagOf, whenText } from "@/components/pages/Following/utils/agenda.ts";
import DitherProgress from "@/components/pages/Downloads/parts/DitherProgress.tsx";
import StateMark from "@/components/pages/Following/parts/StateMark.tsx";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import { InkAccent, InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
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
/** How many of today stand beside the words. The rest is counted. */
const NAMED = 3;

/**
 * The hero of the Calendar: today, what airs, how far the day is, and what comes next. Each dot on the line of the day is one of today's.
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
	const placeOf = (at: number): number => Math.min(1, Math.max(0, (at - start) / (end - start)));
	const hour = (at: number): string => intl.formatTime(at, { hour: "2-digit", minute: "2-digit" });
	const weekday = intl.formatDate(now, { weekday: "long", day: "numeric", month: "long" });

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	return (
		<InkCard
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			glyph={dayMark(now)}
			renderSky={renderSky}
			className="mb-0 max-md:mb-0"
			cardClassName="@container rounded-3xl p-0"
			pond={stage === null ? undefined : { top: stage.horizon - KOI_OVER, height: stage.height - stage.horizon + KOI_OVER, surface: KOI_OVER }}
		>
			<InkTextWash />
			<div data-calendar-hero className="relative flex gap-8 px-6 py-6 max-md:px-4 @max-[50rem]:flex-col @max-[50rem]:gap-4">
				<div ref={anchorRef} className="flex h-64 w-full max-w-[34rem] min-w-0 flex-col justify-center @max-[50rem]:h-auto @max-[50rem]:min-h-56">
					{items && (
						<>
							<InkHeroCopy
								titleAs="h2"
								descriptionOnMobile
								eyebrow={`${intl.formatRelativeTime(0, "day", { numeric: "auto" })} · ${weekday}`}
								title={
									<>
										<span className="block">{t("calendar.hero.today", { mode, count: today.length })}</span>
										<InkAccent>{next ? t("calendar.hero.next", { left: leftText(next.next, words, now) }) : t("calendar.hero.nothing")}</InkAccent>
									</>
								}
							>
								{next
									? [next.series.title, tagOf(next.next, mode), whenText(next.next, words, now)].filter(Boolean).join(" · ")
									: t("calendar.hero.nothing.body")}
							</InkHeroCopy>
							<div className={cn(SMALL_TEXT_WASH, "mt-5 w-full max-w-sm")}>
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
								<div aria-hidden className="mt-1.5 flex justify-between text-[12.5px] font-medium text-foreground/75 tabular-nums">
									<span>{hour(start)}</span>
									<span className="text-foreground">{hour(now)}</span>
									<span>{hour(end)}</span>
								</div>
							</div>
						</>
					)}
				</div>
				{today.length > 0 && (
					<div data-sky-aside className="ml-auto flex w-76 shrink-0 flex-col justify-center gap-2 @max-[50rem]:w-full">
						<ul className="m-0 flex list-none flex-col gap-2 p-0">
							{today.slice(0, NAMED).map((one) => (
								<li key={itemKey(one)}>
									<SeriesLink
										onOpen={onOpen}
										opening={opening}
										series={one.series}
										className="flex h-18 w-full items-center gap-3 rounded-[20px] border border-border/70 bg-card/90 px-3 transition-colors hover:border-foreground/30"
									>
										<ShelfPicture item={one.series} className="h-13 w-9.5 shrink-0 rounded-lg" />
										<span className="min-w-0 flex-1">
											<span className="block truncate text-[14px] font-semibold">{one.series.title}</span>
											<span className="mt-0.5 flex items-center gap-2 text-[13px] text-foreground/75 tabular-nums">
												<span className="truncate">{[hourText(one.next, words, now), tagOf(one.next, mode)].filter(Boolean).join(" · ")}</span>
												<StateMark mode={mode} state={one.state} />
											</span>
										</span>
									</SeriesLink>
								</li>
							))}
						</ul>
						{today.length > NAMED && (
							<p className={cn(SMALL_TEXT_WASH, "self-center text-[13px] font-medium text-foreground/80")}>
								{t("calendar.hero.more", { count: today.length - NAMED })}
							</p>
						)}
					</div>
				)}
			</div>
		</InkCard>
	);
}
