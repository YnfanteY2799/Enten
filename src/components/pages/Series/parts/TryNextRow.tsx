import { BookmarkSimpleIcon, PlusIcon, SpinnerGapIcon, ThumbsUpIcon } from "@phosphor-icons/react";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import usePlanSeries from "../utils/usePlanSeries.ts";
import useOpenSeries from "../utils/useOpenSeries.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { genreName } from "@/utils/i18n/genre.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesTile from "./SeriesTile.tsx";
import { TILES } from "./card.ts";

import type { SeriesDetail } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/** On a cover, so it does not follow the theme. */
const CHIP =
	"absolute z-10 inline-flex items-center gap-1 rounded-full bg-black/65 text-white backdrop-blur-sm transition-[translate,opacity,background-color,color] duration-200 ease-out group-hover/tile:-translate-y-1 motion-reduce:transition-none";

/**
 * *If you liked this, you would like*: what people on AniList who liked this series say to try, the most votes first. Each says what the two have
 * in common, and goes to *Up next* with one press.
 *
 * @example
 * ```tsx
 * <TryNextRow detail={detail} />
 * ```
 */
export default function TryNextRow({ detail }: { detail: SeriesDetail }): ReactNode {
	const { mode, recommended, series: from } = detail;

	// Hooks
	const { t, intl } = useIntl();
	const keys = useShelfKeys(recommended.length);
	const { open, opening } = useOpenSeries();
	const { plan, busy } = usePlanSeries(detail);

	if (recommended.length === 0) return null;

	return (
		<section aria-labelledby="series-recommended">
			<SectionTitle id="series-recommended" mark="おすすめ" icon={ThumbsUpIcon}>
				{t("series.recommended")}
			</SectionTitle>
			<ul ref={keys.ref} aria-labelledby="series-recommended" onKeyDown={keys.onKeyDown} className={TILES}>
				{recommended.map((next, index) => {
					const { series, votes, status } = next;
					const { anilistId, title, year, genres } = series;
					const shared = genres.filter((genre) => from.genres.includes(genre)).slice(0, 2);
					const votesText = t("series.recommended.votes", { count: votes });
					const asking = busy === anilistId;
					return (
						<SeriesTile
							key={anilistId}
							series={series}
							stop={index === keys.stop}
							busy={opening === anilistId}
							onStop={(): void => keys.onStop(index)}
							onOpen={(): void => void open(series, mode)}
							line={[year, shared.map((genre) => genreName(genre, t)).join(", ")].filter(Boolean).join(" · ")}
						>
							<span title={votesText} className={cn(CHIP, "top-2 left-2 h-6 px-2 text-[11.5px] font-semibold tabular-nums")}>
								<ThumbsUpIcon aria-hidden weight="fill" className="size-3" />
								<span aria-hidden>{intl.formatNumber(votes, { notation: "compact" })}</span>
								<span className="sr-only">{votesText}</span>
							</span>
							{status ? (
								// As big as the cover, to stand at its foot: beside the votes there is no room for the longer names.
								<span className="pointer-events-none absolute inset-x-0 top-0 aspect-2/3">
									<span className={cn(CHIP, "bottom-2 left-2 h-6 bg-primary px-2 text-[11.5px] font-semibold text-primary-foreground")}>
										<BookmarkSimpleIcon aria-hidden weight="fill" className="size-3" />
										{t(`library.status.${status}`, { mode })}
									</span>
								</span>
							) : (
								<button
									type="button"
									data-plan
									aria-disabled={asking}
									title={t("series.plan.hint")}
									aria-label={`${t("series.plan")}: ${title}`}
									onClick={(event): void => {
										// The button gives its place to a mark, and the focus goes to the series.
										event.currentTarget.closest("li")?.querySelector<HTMLElement>("[data-shelf-link]")?.focus({ preventScroll: true });
										void plan(next);
									}}
									className={cn(
										FOCUS_RING,
										CHIP,
										"top-1.5 right-1.5 size-8 justify-center group-hover/tile:opacity-100 hover:bg-primary hover:text-primary-foreground focus-visible:opacity-100 aria-disabled:opacity-100 pointer-fine:opacity-0",
									)}
								>
									{asking ? (
										<SpinnerGapIcon aria-hidden weight="bold" className="size-4 motion-safe:animate-spin" />
									) : (
										<PlusIcon aria-hidden weight="bold" className="size-4" />
									)}
								</button>
							)}
						</SeriesTile>
					);
				})}
			</ul>
		</section>
	);
}
