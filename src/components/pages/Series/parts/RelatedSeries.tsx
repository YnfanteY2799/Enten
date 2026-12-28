import { FilmSlateIcon, BookOpenIcon, GraphIcon } from "@phosphor-icons/react";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import useOpenSeries from "../utils/useOpenSeries.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SeriesTile from "./SeriesTile.tsx";
import { TILES } from "./card.ts";

import type { SeriesRelation } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type RelatedSeriesProps = {
	/** The mode of the series in the row. Another one than the page's switches the app over. */
	mode: Mode;
	other?: boolean;
	items: ReadonlyArray<SeriesRelation>;
};

/**
 * A row of covers: what came before and after, or the same story in the other mode.
 *
 * @example
 * ```tsx
 * <RelatedSeries mode="manga" other items={detail.adaptations} />
 * ```
 */
export default function RelatedSeries({ mode, other = false, items }: RelatedSeriesProps): ReactNode {
	// Hooks
	const t = useT();
	const keys = useShelfKeys(items.length);
	const { open, opening } = useOpenSeries();

	if (items.length === 0) return null;

	// Constants
	const id = other ? "series-adaptations" : "series-related";

	return (
		<section aria-labelledby={id}>
			<SectionTitle
				id={id}
				mark={other ? (mode === "manga" ? "漫画" : "映像") : "関連"}
				icon={other ? (mode === "manga" ? BookOpenIcon : FilmSlateIcon) : GraphIcon}
			>
				{t(other ? "series.adaptations" : "series.related", { mode })}
			</SectionTitle>
			<ul ref={keys.ref} aria-labelledby={id} onKeyDown={keys.onKeyDown} className={TILES}>
				{items.map(({ relation, series }, index) => (
					<SeriesTile
						key={series.anilistId}
						series={series}
						stop={index === keys.stop}
						busy={opening === series.anilistId}
						onStop={(): void => keys.onStop(index)}
						onOpen={(): void => void open(series, mode)}
						line={[t("series.relation", { relation }), series.year].filter(Boolean).join(" · ")}
					/>
				))}
			</ul>
		</section>
	);
}
