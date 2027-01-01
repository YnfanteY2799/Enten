import { BookmarkSimpleIcon, CheckIcon, FlameIcon, PlayIcon, PlusIcon, StarIcon } from "@phosphor-icons/react";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { timeOf } from "@/components/pages/Home/utils/season.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesLink from "./SeriesLink.tsx";

import type { SeasonSeries, SeriesCard, Trailer } from "@/api/Search/index.ts";
import type { FollowFrom } from "../utils/useFollowFrom.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type ChartCardProps = {
	mode: Mode;
	series: SeasonSeries;
	/** Among the first that people wait for. */
	popular: boolean;
	followed: boolean;
	follow: FollowFrom;
	onOpen: (series: SeriesCard) => void;
	opening: string | null;
};

const CHIP = "inline-flex items-center gap-1 rounded-full bg-card/92 px-2 py-1 text-[12px] leading-none font-semibold text-foreground tabular-nums";
const ROUND = "grid size-9 shrink-0 place-items-center rounded-full border";
const QUIET = "cursor-pointer border-border/70 transition-colors hover:bg-foreground/5 hover:text-primary";
const LIT = "border-transparent bg-foreground text-background";

const SITES: Record<Trailer["site"], { name: string; page: (id: string) => string }> = {
	youtube: { name: "YouTube", page: (id) => `https://www.youtube.com/watch?v=${id}` },
	dailymotion: { name: "Dailymotion", page: (id) => `https://www.dailymotion.com/video/${id}` },
};

/**
 * A series of the chart: its cover with the day it starts and its studio, and under it *Follow*, *Plan* and the trailer.
 *
 * Trap: the trailer opens in the browser. Nothing of the site that has it is loaded here, and it hears nothing before the press.
 *
 * @example
 * ```tsx
 * <ChartCard mode="anime" series={series} popular={place < 3} followed={false} follow={follow} onOpen={open} opening={opening} />
 * ```
 */
export default function ChartCard({ mode, series, popular, followed, follow, onOpen, opening }: ChartCardProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { starts, studio, genres, mine, title: name, score, trailer, episodes } = series;
	const start = timeOf(starts);
	const when = start === null ? t("planner.noDay") : intl.formatDate(start, starts?.day ? { day: "numeric", month: "short" } : { month: "long" });
	const about = [genres.slice(0, 2).join(", "), episodes !== null && t("calendar.season.episodes", { count: episodes })].filter(Boolean).join(" · ");
	const isChanging = follow.busy.has(seriesKey(series));
	const plan = followed ? null : follow.planOf(series);
	const planning = t("library.status.planning", { mode });
	const site = trailer && SITES[trailer.site];

	return (
		<article data-entry={name} className="flex h-full min-w-0 flex-col">
			<SeriesLink series={series} onOpen={onOpen} opening={opening} className="group/chart w-full rounded-[20px]">
				<span className="relative block overflow-hidden rounded-[20px] ring-1 ring-foreground/10">
					<ShelfPicture
						item={series}
						className="aspect-2/3 w-full transition-transform duration-500 ease-out group-hover/chart:scale-[1.03] motion-reduce:transition-none"
					/>
					<span className="absolute inset-x-2.5 top-2.5 flex flex-wrap items-start gap-1">
						{popular && (
							<span className={CHIP}>
								<FlameIcon aria-hidden weight="fill" className="size-3.5 text-primary" />
								{t("chart.popular")}
							</span>
						)}
						{mine && <span className={cn(CHIP, "bg-primary text-primary-foreground")}>{t("home.widget.season.yours")}</span>}
						{score !== null && (
							<span title={t("series.progress.anilist")} className={cn(CHIP, "ml-auto")}>
								<StarIcon aria-hidden weight="fill" className="size-3.5 text-primary" />
								<span className="sr-only">{t("series.progress.anilist")} </span>
								{intl.formatNumber(score / 10, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
							</span>
						)}
					</span>
					<span className="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/85 to-transparent px-3 pt-10 pb-2.5 text-[12.5px] font-medium text-white tabular-nums">
						{[when, studio].filter(Boolean).join(" · ")}
					</span>
				</span>
				<span className="mt-2.5 line-clamp-2 text-[14.5px] leading-snug font-semibold group-hover/chart:underline group-hover/chart:underline-offset-4">
					{name}
				</span>
				<span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-muted-foreground">{about}</span>
			</SeriesLink>
			<div className="mt-auto flex gap-1.5 pt-3">
				<button
					type="button"
					data-tool="follow"
					aria-busy={isChanging}
					aria-pressed={followed}
					aria-label={t(followed ? "calendar.tool.unfollow" : "calendar.tool.follow", { name })}
					onClick={(): void => (followed ? follow.unfollow(series) : follow.follow(series, null))}
					className={cn(
						FOCUS_RING,
						"flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition-colors aria-busy:cursor-progress aria-busy:opacity-70",
						followed ? LIT : "border-border/70 hover:bg-foreground/5",
					)}
				>
					{followed ? (
						<CheckIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />
					) : (
						<PlusIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />
					)}
					<span className="truncate">{t(followed ? "rules.following" : "rules.follow")}</span>
				</button>
				{plan === "free" && (
					<button
						type="button"
						data-tool="plan"
						aria-busy={isChanging}
						onClick={(): void => follow.plan(series)}
						title={t("calendar.tool.plan", { name, status: planning })}
						aria-label={t("calendar.tool.plan", { name, status: planning })}
						className={cn(FOCUS_RING, ROUND, QUIET, "aria-busy:cursor-progress aria-busy:opacity-70")}
					>
						<BookmarkSimpleIcon aria-hidden weight="bold" className="size-4" />
					</button>
				)}
				{plan === "planned" && (
					<span role="img" title={planning} aria-label={planning} className={cn(ROUND, LIT)}>
						<BookmarkSimpleIcon aria-hidden weight="fill" className="size-4" />
					</span>
				)}
				{trailer && site && (
					<button
						type="button"
						data-tool="trailer"
						onClick={(): void => void openUrl(site.page(trailer.id)).catch(() => undefined)}
						title={t("chart.trailer", { name, site: site.name })}
						aria-label={t("chart.trailer", { name, site: site.name })}
						className={cn(FOCUS_RING, ROUND, QUIET)}
					>
						<PlayIcon aria-hidden weight="fill" className="size-4" />
					</button>
				)}
			</div>
		</article>
	);
}
