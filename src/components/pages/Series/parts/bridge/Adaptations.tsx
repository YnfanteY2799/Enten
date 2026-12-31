import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import { BookOpenIcon, FilmSlateIcon } from "@phosphor-icons/react";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import useOpenSeries from "../../utils/useOpenSeries.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useBridge from "../../utils/useBridge.ts";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesTile from "../SeriesTile.tsx";
import { TILES } from "../card.ts";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * The same story in the other mode, each with the chapter the anime ends at, or a way to say it (F53). Opening one switches the app over.
 *
 * @example
 * ```tsx
 * <Adaptations page={page} />
 * ```
 */
export default function Adaptations({ page }: { page: SeriesPageModel }): ReactNode {
	const mode = page.detail.mode === "anime" ? "manga" : "anime";

	// Hooks
	const t = useT();
	const { bridges } = useBridge(page);
	const [, patchParams] = useUrlParams();
	const keys = useShelfKeys(bridges.length);
	const { open, opening } = useOpenSeries();

	if (bridges.length === 0) return null;

	return (
		<section aria-labelledby="series-adaptations">
			<SectionTitle id="series-adaptations" mark={mode === "manga" ? "漫画" : "映像"} icon={mode === "manga" ? BookOpenIcon : FilmSlateIcon}>
				{t("series.adaptations", { mode })}
			</SectionTitle>
			<ul ref={keys.ref} aria-labelledby="series-adaptations" onKeyDown={keys.onKeyDown} className={TILES}>
				{bridges.map(({ other: { relation, series }, link }, index) => (
					<SeriesTile
						key={seriesKey(series)}
						series={series}
						stop={index === keys.stop}
						busy={opening === seriesKey(series)}
						onStop={(): void => keys.onStop(index)}
						onOpen={(): void => void open(series, mode)}
						line={[t("series.relation", { relation }), series.year].filter(Boolean).join(" · ")}
					>
						<button
							type="button"
							tabIndex={index === keys.stop ? 0 : -1}
							onClick={(): void => patchParams({ bridge: seriesKey(series) })}
							className={cn(
								FOCUS_RING,
								"mt-1.5 inline-flex min-h-7 items-center rounded-[14px] px-2.5 py-1 text-left text-[12.5px] font-medium tabular-nums transition-colors",
								link ? "bg-primary/10 text-foreground hover:bg-primary/18" : "bg-foreground/6 text-foreground/75 hover:bg-foreground/12 hover:text-foreground",
							)}
						>
							{link ? t("series.bridge.ends", { n: link.coveredThrough }) : t("series.bridge.say")}
						</button>
					</SeriesTile>
				))}
			</ul>
		</section>
	);
}
