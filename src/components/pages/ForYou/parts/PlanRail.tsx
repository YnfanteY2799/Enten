import { BookOpenIcon, PlayIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import ShelfPicture from "@/components/pages/Library/parts/ShelfPicture.tsx";
import SeriesLink from "@/components/pages/Calendar/parts/SeriesLink.tsx";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { usePlayerStore } from "@/stores/playerStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import DismissButton, { QUIET } from "./DismissButton.tsx";
import { reasonText } from "../utils/words.ts";
import useStart from "../utils/useStart.ts";
import ShelfTitle from "./ShelfTitle.tsx";

import type { PickActions } from "../utils/types.ts";
import type { Pick } from "@/api/ForYou/index.ts";
import type { ReactNode } from "react";

/**
 * *Waiting in Plan to Watch*: the first ones of the plan, in its order. One whose first episode is on this computer starts here.
 *
 * @example
 * ```tsx
 * <PlanRail picks={page.plan} actions={actions} />
 * ```
 */
export default function PlanRail({ picks, actions }: { picks: ReadonlyArray<Pick>; actions: PickActions }): ReactNode {
	const { mode, open, opening, dismiss } = actions;

	// Hooks
	const words = useIntl();
	const begin = useStart(mode);
	const starting = usePlayerStore((state) => state.starting);

	// Constants
	const { t } = words;

	return (
		<section aria-labelledby="foryou-plan">
			<ShelfTitle id="foryou-plan" mark="待">
				{t("foryou.waiting", { mode })}
			</ShelfTitle>
			<ol aria-labelledby="foryou-plan" className="m-0 mt-4 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-3 p-0">
				{picks.map((pick) => {
					const { series, reason, start } = pick;
					const count = mode === "manga" ? series.chapters : series.episodes;
					const wait = start !== null && starting === start.fileId;
					const Glyph = wait ? SpinnerGapIcon : mode === "manga" ? BookOpenIcon : PlayIcon;
					return (
						<li key={seriesKey(series)} className="flex items-center gap-1 rounded-[22px] border border-border/60 bg-card/70 p-3 pr-2">
							<SeriesLink series={series} onOpen={open} opening={opening} className="group/link flex min-w-0 flex-1 items-center gap-3.5 rounded-[14px]">
								<ShelfPicture item={series} className="h-18 w-12.5 shrink-0 rounded-[10px] ring-1 ring-foreground/10" />
								<span className="min-w-0 flex-1">
									<span className="line-clamp-2 text-[14px] leading-snug font-semibold underline-offset-4 group-hover/link:underline">{series.title}</span>
									<span data-reason={reason.kind} className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted-foreground">
										{[reasonText(reason, "beside", mode, words), count !== null && reasonText({ kind: "length", count }, "card", mode, words)]
											.filter(Boolean)
											.join(" · ")}
									</span>
								</span>
							</SeriesLink>
							{start && (
								<button
									type="button"
									aria-disabled={wait}
									onClick={(): void => begin(pick, start)}
									aria-label={t("home.tonight.startLabel", { title: series.title, unit: unitName(start, t) })}
									className={cn(
										FOCUS_RING,
										"ml-1 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-[13.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90",
									)}
								>
									<Glyph aria-hidden weight={wait ? "bold" : "fill"} className={cn("size-3.5", wait && "motion-safe:animate-spin")} />
									{t("home.tonight.start")}
								</button>
							)}
							<DismissButton title={series.title} onDismiss={(): void => dismiss(pick)} className={QUIET} />
						</li>
					);
				})}
			</ol>
		</section>
	);
}
