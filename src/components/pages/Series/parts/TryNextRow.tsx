import { BookmarkSimpleIcon, ThumbsUpIcon } from "@phosphor-icons/react";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import usePlanSeries from "../utils/usePlanSeries.ts";
import useOpenSeries from "../utils/useOpenSeries.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { genreName } from "@/utils/i18n/genre.ts";
import { cn } from "@/utils/functions/helpers.ts";
import PlanButton, { CHIP } from "./PlanButton.tsx";
import SeriesTile from "./SeriesTile.tsx";
import { TILES } from "./card.ts";

import type { SeriesDetail } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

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

	// Constants
	const own = new Set(from.genres);
	if (recommended.length === 0) return null;

	return (
		<section aria-labelledby="series-recommended">
			<SectionTitle id="series-recommended" mark="おすすめ" icon={ThumbsUpIcon}>
				{t("series.recommended")}
			</SectionTitle>
			<ul ref={keys.ref} aria-labelledby="series-recommended" onKeyDown={keys.onKeyDown} className={TILES}>
				{recommended.map((next, index) => {
					const { series, votes, status } = next;
					const { title, year, genres } = series;
					const key = seriesKey(series);
					const shared = genres.filter((genre) => own.has(genre)).slice(0, 2);
					const votesText = t("series.recommended.votes", { count: votes });
					const asking = busy === key;
					return (
						<SeriesTile
							key={key}
							series={series}
							stop={index === keys.stop}
							busy={opening === key}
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
								<PlanButton title={title} busy={asking} onPlan={(): void => void plan(next)} />
							)}
						</SeriesTile>
					);
				})}
			</ul>
		</section>
	);
}
