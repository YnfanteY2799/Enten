import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { GraphIcon } from "@phosphor-icons/react";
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
	mode: Mode;
	items: ReadonlyArray<SeriesRelation>;
};

/**
 * A row of covers: what came before and after.
 *
 * @example
 * ```tsx
 * <RelatedSeries mode="manga" items={detail.related} />
 * ```
 */
export default function RelatedSeries({ mode, items }: RelatedSeriesProps): ReactNode {
	// Hooks
	const t = useT();
	const keys = useShelfKeys(items.length);
	const { open, opening } = useOpenSeries();

	if (items.length === 0) return null;

	return (
		<section aria-labelledby="series-related">
			<SectionTitle id="series-related" mark="関連" icon={GraphIcon}>
				{t("series.related", { mode })}
			</SectionTitle>
			<ul ref={keys.ref} aria-labelledby="series-related" onKeyDown={keys.onKeyDown} className={TILES}>
				{items.map(({ relation, series }, index) => (
					<SeriesTile
						key={seriesKey(series)}
						series={series}
						stop={index === keys.stop}
						busy={opening === seriesKey(series)}
						onStop={(): void => keys.onStop(index)}
						onOpen={(): void => void open(series, mode)}
						line={[t("series.relation", { relation }), series.year].filter(Boolean).join(" · ")}
					/>
				))}
			</ul>
		</section>
	);
}
