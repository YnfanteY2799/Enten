import usePlanSeries from "@/components/pages/Series/utils/usePlanSeries.ts";
import NamedTile from "./NamedTile.tsx";
import GlideHeight from "./GlideHeight.tsx";
import Fold from "./Fold.tsx";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import useSize from "@/components/pages/Home/utils/useSize.ts";
import { CaretDownIcon, SquaresFourIcon } from "@phosphor-icons/react";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type NamedSeriesProps = {
	mode: Mode;
	/** The query as it was searched: the opened shelf is remembered by it. */
	query: string;
	/** The one the words name. */
	from: SeriesCard;
	series: ReadonlyArray<SeriesCard>;
	/** What is in the library, by `seriesKey`. */
	owned: ReadonlyMap<string, LibraryItem>;
	/** Set while the user says which series the words mean: a cover then picks and does not open. */
	onPick?: (series: SeriesCard) => void;
	/** The one being kept as the pick. */
	pickingId: string | null;
	pickFailed: boolean;
	/** Searches the sources for the name of one of them. */
	onFind: (query: string) => void;
};

/** The least width of a cover and the gap between two, in pixels, as in the grid's classes. */
const TILE = 152;
const GAP = 16;

/** The search whose shelf was opened last, for this session: back from a series, the page is as it was left. */
let openedFor: string | null = null;

/**
 * Everything AniList has with the name that was searched: the other seasons, the films, the specials. One row, and the rest on request, so
 * the releases stay near. A cover opens the series' page, also of one that is not in the library. On it are two more ways on: its releases, and the plan.
 *
 * Why a cover does not pick: a pick is remembered for these words and new downloads are filed by it, and looking around must not do that.
 *
 * @example
 * ```tsx
 * <NamedSeries mode="anime" query="gintama" from={series} series={others} owned={owned} pickingId={null} pickFailed={false} onFind={search} />
 * ```
 */
export default function NamedSeries({ mode, query, from, series, owned, onPick, pickingId, pickFailed, onFind }: NamedSeriesProps): ReactNode {
	// Constants
	const key = `${mode}:${query}`;

	// State
	const [opened, setOpened] = useState<boolean>(() => openedFor === key);

	// Hooks
	const t = useT();
	const [sizeRef, { width }] = useSize<HTMLDivElement>();
	const { open, opening } = useOpenSeries();
	const { plan, busy: planning } = usePlanSeries({ mode, series: from });

	// Constants
	const columns = Math.max(1, Math.floor((width + GAP) / (TILE + GAP)));
	const more = series.length > columns;
	const shown = opened ? series : series.slice(0, columns);
	const keys = useShelfKeys(shown.length);

	// Functions
	function toggle(): void {
		openedFor = opened ? null : key;
		setOpened(!opened);
	}

	function choose(one: SeriesCard): void {
		// One of the library is known by its own row, also without a tracker to ask.
		if (!onPick) void open(owned.get(seriesKey(one)) ?? one, mode);
		else if (pickingId === null) onPick(one);
	}

	if (series.length === 0) return null;

	return (
		<section aria-labelledby="search-named" data-picking={onPick ? "" : undefined} className="mt-5">
			<div className="flex items-center justify-between gap-4">
				<SectionTitle id="search-named" icon={SquaresFourIcon} mark="関連">
					{t(onPick ? "search.match.pickLead" : "search.named.title")}
				</SectionTitle>
				{more && (
					<button
						type="button"
						onClick={toggle}
						aria-expanded={opened}
						className={cn(
							FOCUS_RING,
							"inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium text-foreground tabular-nums transition-colors hover:bg-foreground/6",
						)}
					>
						{opened ? t("search.named.fewer") : t("search.named.all", { total: series.length })}
						<CaretDownIcon aria-hidden weight="bold" className={cn("size-3.5 transition-transform duration-300", opened && "rotate-180")} />
					</button>
				)}
			</div>
			<Fold open={onPick !== undefined}>
				<p className="mt-1 text-[13.5px] text-muted-foreground">{t("search.match.pickHint")}</p>
			</Fold>
			<Fold open={pickFailed}>
				<p role="alert" className="mt-1 text-[13.5px] text-destructive">
					{t("search.match.pickFailed")}
				</p>
			</Fold>
			<div ref={sizeRef} className="mt-4">
				<GlideHeight>
					<ul
						ref={keys.ref}
						onKeyDown={keys.onKeyDown}
						aria-labelledby="search-named"
						className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(9.5rem,100%),1fr))] gap-x-4 gap-y-6 p-0"
					>
						{shown.map((one, index) => {
							const name = seriesKey(one);
							return (
								<NamedTile
									key={name}
									mode={mode}
									series={one}
									onFind={onFind}
									place={index % columns}
									stop={index === keys.stop}
									picking={onPick !== undefined}
									planning={planning === name}
									item={owned.get(name) ?? null}
									onOpen={(): void => choose(one)}
									onStop={(): void => keys.onStop(index)}
									busy={(onPick ? pickingId : opening) === name}
									onPlan={(): void => void plan({ series: one })}
								/>
							);
						})}
					</ul>
				</GlideHeight>
			</div>
		</section>
	);
}
