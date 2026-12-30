import { CheckCircleIcon, ListPlusIcon } from "@phosphor-icons/react";
import usePlacing, { placeName } from "../../utils/placing.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { seriesPath } from "../../utils/paths.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { unitLabel } from "../../utils/words.ts";
import { Link } from "react-router";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { Placed } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

const SMALL = cn(
	FOCUS_RING,
	"inline-flex h-8 shrink-0 items-center rounded-full bg-foreground/8 px-3.5 text-[13px] font-semibold transition-colors hover:bg-foreground/14 disabled:opacity-50",
);
const ROW = "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] bg-primary/8 px-4 py-2.5";

/**
 * The specials and other series that have a place between the episodes, or the place this one has in another (D-93).
 *
 * @example
 * ```tsx
 * <PlacedStrip page={page} />
 * ```
 */
export default function PlacedStrip({ page }: { page: SeriesPageModel }): ReactNode {
	const { detail, specials } = page;
	const { placed, placedIn, mode, counted, series } = detail;
	const seriesId = series.seriesId ?? 0;

	// Hooks
	const t = useT();
	const { mutate, isPending } = usePlacing(mode);

	if (placed.length === 0 && !placedIn) return null;

	// Functions
	function takeOut({ after, unitId, series: guest }: Placed, name: string): void {
		const piece = guest ? { guestId: guest.seriesId } : { unitId: unitId ?? 0 };
		mutate({ hostId: seriesId, piece, name, after: null, was: { hostId: seriesId, after }, kind: counted });
	}

	function renderPlaced(one: Placed): ReactNode {
		const special = specials.find(({ id }) => id === one.unitId);
		const name = one.series?.title ?? (special ? (page.titleOf(special) ?? unitLabel(special, t)) : t("series.tab.specials"));
		return (
			<li key={one.id} className={ROW}>
				{one.done ? (
					<CheckCircleIcon aria-hidden weight="fill" className="size-5 shrink-0 text-primary" />
				) : (
					<ListPlusIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
				)}
				<p className="min-w-0 flex-1 basis-60 text-[14px] tabular-nums">
					{t("series.place.line", { name, place: placeName(one.after, counted, t) })}
					{one.done && <span className="sr-only"> {t("library.next.finished")}</span>}
				</p>
				{one.series && (
					<Link to={seriesPath(one.series.seriesId)} className={SMALL}>
						{t("series.part.open")}
					</Link>
				)}
				<button type="button" disabled={isPending} onClick={(): void => takeOut(one, name)} className={SMALL}>
					{t("series.place.remove")}
				</button>
			</li>
		);
	}

	return (
		<ul data-series-placed aria-label={t("series.place.list")} className="m-0 mb-4 flex list-none flex-col gap-2 p-0">
			{placedIn && (
				<li className={ROW}>
					<ListPlusIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-primary" />
					<p className="min-w-0 flex-1 basis-60 text-[14px] tabular-nums">
						{t("series.place.in", { name: placedIn.series.title, place: placeName(placedIn.after, counted, t) })}
					</p>
					<Link to={seriesPath(placedIn.series.seriesId)} className={SMALL}>
						{t("series.part.open")}
					</Link>
					<button type="button" onClick={(): void => page.place("series")} className={SMALL}>
						{t("series.place.change")}
					</button>
				</li>
			)}
			{placed.map(renderPlaced)}
		</ul>
	);
}
