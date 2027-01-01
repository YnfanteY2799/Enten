import { ArrowUpIcon } from "@phosphor-icons/react";
import { isAlike, shortName, type Release } from "../utils/releases.ts";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import type { ReactNode } from "react";
import { CARD } from "./card.ts";
import ReleaseTools from "./ReleaseTools.tsx";
import SmoothHeight from "./SmoothHeight.tsx";
import useReleaseView, { SHOWN } from "../utils/useReleaseView.ts";
import ReleasesHeader from "./ReleasesHeader.tsx";
import ReleasesBody from "./ReleasesBody.tsx";
import OtherReleases from "./OtherReleases.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { SideColumn } from "../utils/useSideColumn.ts";

type ReleaseOptionsProps = { page: SeriesPageModel; side: SideColumn; onShare: (file: LibraryFile) => void };

/** The name of the best one the sources have, when it is not here and not like what is. */
function betterOf(top: Release | undefined, held: ReadonlyArray<Release>): string | null {
	const named = ({ parsed, hit }: Release): { parsed: Release["parsed"]; name: string } => ({ parsed, name: hit.title });
	if (!top || held.length === 0) return null;
	return held.some((one) => one === top || isAlike(named(one), named(top))) ? null : shortName(top.parsed, top.hit.title);
}

/**
 * *Release options*: what the sources have of the picked episode, chapter or volume, the best first, each with *Get*. The one you have is on
 * top of them, with *Play*, and while it is one of them the others wait behind *Other versions*: whoever has the episode mostly comes to play it.
 *
 * @example
 * ```tsx
 * <ReleaseOptions page={page} side={side} onShare={setSharing} />
 * ```
 */
export default function ReleaseOptions({ page, side, onShare }: ReleaseOptionsProps): ReactNode {
	// Hooks
	const t = useT();
	const view = useReleaseView(page);

	// Constants
	const { selected, releases, allReleases, releasesState } = page;
	const name = selected ? unitLabel(selected, t) : t("series.releases.everything");
	const { held, others, shown, tucks, apart, all, sort, tools } = view;
	const tucked = tucks && !apart;
	const ready = releasesState === "ready";
	const count = held.length + others.length;
	const better = ready && tucked && betterOf(allReleases[0], held);

	return (
		<section id="series-releases" aria-labelledby="series-releases-title" className={cn(CARD, "p-2")}>
			<ReleasesHeader page={page} side={side} name={name} onShare={onShare} />
			<Fold open={!side.folded.has("releases")}>
				<div id="series-releases-body">
					<Fold open={tools}>
						<ReleaseTools page={page} count={releases.length} sort={sort} onSort={view.setSort} />
					</Fold>
					<SmoothHeight token={`${releasesState} ${shown.map(({ key }) => key).join(" ")}`}>
						<ReleasesBody page={page} name={name} shown={shown} />
					</SmoothHeight>
					{better && (
						<p className="flex items-center gap-1.5 px-3 pt-2 pb-1 text-[13px] text-muted-foreground">
							<ArrowUpIcon aria-hidden weight="bold" className="size-3.5 shrink-0 text-primary" />
							{t("series.releases.better", { name: better })}
						</p>
					)}
					{ready && !tucked && count > SHOWN && (
						<button
							type="button"
							aria-expanded={all}
							onClick={view.toggleAll}
							className={cn(FOCUS_RING, "mt-1 h-9 w-full rounded-[14px] text-[13.5px] font-semibold text-primary hover:bg-foreground/5")}
						>
							{all ? t("series.releases.fewer") : t("series.releases.all", { count: releases.length })}
						</button>
					)}
					<OtherReleases page={page} view={view} />
				</div>
			</Fold>
		</section>
	);
}
