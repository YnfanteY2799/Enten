import { ArrowsLeftRightIcon, CaretDownIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type useReleaseView from "../utils/useReleaseView.ts";
import type { ReactNode } from "react";

type OtherReleasesProps = {
	page: SeriesPageModel;
	view: ReturnType<typeof useReleaseView>;
};

const WIDE_BUTTON = cn(
	FOCUS_RING,
	"flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-[18px] border border-border/70 px-3 text-[13.5px] font-semibold whitespace-nowrap transition-colors hover:bg-foreground/5",
);

/**
 * Under the releases of the picker: *Other versions* than the one that is here, and *Compare*. Nothing when there is nothing beside it.
 *
 * @example
 * ```tsx
 * <OtherReleases page={page} view={view} />
 * ```
 */
export default function OtherReleases({ page, view }: OtherReleasesProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { selected, allReleases, mine, releasesState, compare } = page;
	const { tucks, apart, setApart, others, has } = view;
	// What is here and not in the list is compared too.
	const count = allReleases.length + (selected?.file && mine.size === 0 ? 1 : 0);
	const compared = count > 1 ? selected : null;

	if (releasesState !== "ready" || (!tucks && !compared)) return null;
	return (
		<div className="mt-1.5 flex gap-1.5">
			{tucks && (
				<button type="button" data-others aria-expanded={apart} onClick={(): void => setApart(!apart)} className={cn(WIDE_BUTTON, "flex-[1.5]")}>
					<span className="truncate">{apart ? t("series.releases.onlyMine") : t("series.releases.others", { count: others.length })}</span>
					<CaretDownIcon
						aria-hidden
						weight="bold"
						className={cn("size-3.5 shrink-0 opacity-60 transition-[rotate] duration-300 motion-reduce:transition-none", apart && "rotate-180")}
					/>
				</button>
			)}
			{compared && (
				<button
					type="button"
					data-compare
					onClick={(): void => compare(compared)}
					title={tucks ? t("series.compare.withBest") : undefined}
					aria-label={tucks ? t("series.compare.withBest") : undefined}
					className={WIDE_BUTTON}
				>
					<ArrowsLeftRightIcon aria-hidden weight="bold" className="size-4 shrink-0" />
					{t(tucks ? "series.compare.short" : has ? "series.compare.withBest" : "series.compare")}
				</button>
			)}
		</div>
	);
}
