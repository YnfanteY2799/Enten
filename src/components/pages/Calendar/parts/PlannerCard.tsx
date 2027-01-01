import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import { CheckIcon, QuestionIcon, XIcon, type Icon } from "@phosphor-icons/react";
import { timeOf } from "@/components/pages/Home/utils/season.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesLink from "./SeriesLink.tsx";

import type { SeasonChoice } from "@/api/Rules/index.ts";
import type { SeasonSeries, SeriesCard } from "@/api/Search/index.ts";
import type { ReactNode } from "react";

const CHOICES: ReadonlyArray<{ choice: SeasonChoice; icon: Icon }> = [
	{ choice: "keep", icon: CheckIcon },
	{ choice: "maybe", icon: QuestionIcon },
	{ choice: "skip", icon: XIcon },
];

type PlannerCardProps = {
	series: SeasonSeries;
	choice: SeasonChoice | null;
	onPick: (series: SeasonSeries, choice: SeasonChoice) => void;
	onOpen: (series: SeriesCard) => void;
	opening: string | null;
};

/**
 * A series of the season with *Keep*, *Maybe* and *Skip*. The one that is on takes itself back.
 *
 * @example
 * ```tsx
 * <PlannerCard series={series} choice="keep" onPick={pick} onOpen={open} opening={opening} />
 * ```
 */
export default function PlannerCard({ series, choice, onPick, onOpen, opening }: PlannerCardProps): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { starts, studio, genres, mine, title } = series;
	const start = timeOf(starts);
	const when = start === null ? t("planner.noDay") : intl.formatDate(start, starts?.day ? { day: "numeric", month: "short" } : { month: "long" });

	return (
		<article
			data-pick={choice ?? "open"}
			className={cn(
				"flex min-w-0 flex-col overflow-hidden rounded-3xl border bg-card/70 transition-[border-color,opacity]",
				choice === "keep" ? "border-primary/60" : "border-border/60",
				choice === "skip" && "opacity-60 focus-within:opacity-100 hover:opacity-100",
			)}
		>
			<SeriesLink series={series} onOpen={onOpen} opening={opening} className="group/pick rounded-3xl">
				<span className="relative block">
					<ShelfPicture wide item={series} className="aspect-16/9 w-full" />
					<span className="absolute top-3 left-3 rounded-full bg-card/92 px-2.5 py-1 text-[12px] leading-none font-semibold text-foreground tabular-nums">
						{when}
					</span>
					{mine && (
						<span className="absolute top-3 right-3 rounded-full bg-primary px-2.5 py-1 text-[12px] leading-none font-semibold text-primary-foreground">
							{t("home.widget.season.yours")}
						</span>
					)}
				</span>
				<span className="block px-4 pt-3.5">
					<span className="line-clamp-2 min-h-[2.6em] text-[14.5px] leading-[1.3] font-semibold group-hover/pick:underline group-hover/pick:underline-offset-4">
						{title}
					</span>
					<span className="mt-1 block truncate text-[12.5px] text-muted-foreground">{[studio, genres.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}</span>
				</span>
			</SeriesLink>
			<fieldset aria-label={title} className="m-0 mt-auto grid min-w-0 grid-cols-3 gap-1.5 border-0 p-4 pt-3">
				{CHOICES.map(({ choice: one, icon: ChoiceIcon }) => (
					<button
						key={one}
						type="button"
						aria-pressed={choice === one}
						onClick={(): void => onPick(series, one)}
						className={cn(
							FOCUS_RING,
							"flex h-9 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-1.5 text-[13px] font-medium transition-colors",
							choice !== one && "border-border/70 text-foreground/80 hover:bg-foreground/5",
							choice === one && (one === "keep" ? "border-transparent bg-primary text-primary-foreground" : "border-transparent bg-foreground text-background"),
						)}
					>
						<ChoiceIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />
						<span className="truncate">{t(`planner.pick.${one}`)}</span>
					</button>
				))}
			</fieldset>
		</article>
	);
}
