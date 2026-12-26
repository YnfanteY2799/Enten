import { FilmSlateIcon, BookOpenIcon, GraphIcon } from "@phosphor-icons/react";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import useOpenSeries from "../utils/useOpenSeries.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import SeriesCover from "./SeriesCover.tsx";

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
			<ul
				ref={keys.ref}
				aria-labelledby={id}
				onKeyDown={keys.onKeyDown}
				className="m-0 mt-4 grid list-none grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-x-5 gap-y-6 p-0"
			>
				{items.map(({ relation, series }, index) => (
					<li key={series.anilistId} className="min-w-0">
						<button
							type="button"
							data-shelf-link
							aria-busy={opening === series.anilistId}
							tabIndex={index === keys.stop ? 0 : -1}
							onFocus={(): void => keys.onStop(index)}
							onClick={(): void => void open(series, mode)}
							className={cn(FOCUS_RING, "group/rel block w-full rounded-[16px] text-left")}
						>
							<SeriesCover
								series={series}
								className={cn(
									"aspect-2/3 w-full rounded-[16px] shadow-none transition-[translate,opacity] duration-200 ease-out group-hover/rel:-translate-y-1 group-focus-visible/rel:-translate-y-1 motion-reduce:transition-none",
									opening === series.anilistId && "opacity-60",
								)}
							/>
							<span title={series.title} className="mt-2.5 line-clamp-2 text-[14px] leading-snug font-semibold">
								{series.title}
							</span>
							<span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
								{[t("series.relation", { relation }), series.year].filter(Boolean).join(" · ")}
							</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}
