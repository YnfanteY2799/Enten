import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import DitherFrame from "@/components/ui/dither/DitherFrame.tsx";
import { ArrowClockwiseIcon, CompassIcon, ListNumbersIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import CardAction from "./CardAction.tsx";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { SEARCH_FACES } from "../utils/emptyFaces.ts";
import SideCard from "./SideCard.tsx";

import type { Mode } from "@/types/common.ts";

type PlanToWatchProps = {
	mode: Mode;
	/** The list is on its way: numbered places in dithered ink stand in for it. */
	loading?: boolean;
	/** Asks for the list again (*Refresh* beside the title). M08 passes its query's refetch. */
	onRefresh?: () => void;
	/** Takes the reader to *Wander by genre*. Leave out where it is not on the page (while results show, outside the app). */
	onBrowse?: () => void;
};

/**
 * Plan to Watch / Read on Search (F67). The list is the library's `planning` status in the user's order (`plan_order`).
 *
 * The card's border is dithered ink (`DitherFrame`). While the list loads, ink runs round it, *Refresh* beside the title turns, and
 * numbered places in dithered ink (`DitherCard`) stand where the series will. Empty, it shows a face, what goes here and a way to find
 * something, centred: *Browse by genre*, when that section is on the page.
 * Trap: nothing feeds it yet. The library and its Plan button arrive with M08: its query sets `loading` and `onRefresh`. Until then it shows
 * the empty state and never invents covers, and *Refresh* only draws the empty state again.
 * The card folds only once it holds series (`collapsible`): an empty one has nothing to put away.
 *
 * @example
 * ```tsx
 * <PlanToWatch mode="anime" loading={isFetching} onRefresh={refetch} onBrowse={showGenres} />
 * ```
 */
export default function PlanToWatch({ mode, loading = false, onRefresh, onBrowse }: PlanToWatchProps): ReactNode {
	// State
	/** Draws the empty state again (a new face) when *Refresh* has no list to ask for yet. */
	const [redraw, setRedraw] = useState<number>(0);

	// Hooks
	const t = useT();
	const { intl } = useIntl();

	// Constants
	const verb = mode === "anime" ? "watch" : "read";
	/** Series in the plan. None until M08 fills the list. */
	const planned = 0;

	return (
		<SideCard
			id={`plan-${mode}`}
			title={t(`search.plan.title.${verb}`)}
			icon={ListNumbersIcon}
			mark="予定"
			collapsible={planned > 0}
			frame={<DitherFrame running={loading} radius={22} />}
			action={
				<CardAction
					icon={ArrowClockwiseIcon}
					label={t(loading ? "search.plan.refreshing" : "search.plan.refresh")}
					busy={loading}
					onClick={onRefresh ?? ((): void => setRedraw((count) => count + 1))}
				/>
			}
		>
			{loading ? (
				<div role="status" aria-label={t(`search.plan.loading.${verb}`)} className="grid grid-cols-4 gap-2.5 pt-4">
					{[0, 1, 2, 3].map((place) => (
						<DitherCard key={place} index={place} label={intl.formatNumber(place + 1)} className="rounded-[10px]" />
					))}
				</div>
			) : (
				<KaomojiEmpty
					compact
					key={`${mode}-${redraw}`}
					faces={SEARCH_FACES.plan}
					kind={`search-plan-${mode}`}
					line={t("search.plan.empty")}
					hint={t(`search.plan.emptyHint.${verb}`)}
					action={
						onBrowse && (
							<button
								type="button"
								onClick={onBrowse}
								className="inline-flex h-8 items-center gap-2 rounded-full border border-border/80 bg-background/60 px-3.5 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
							>
								<CompassIcon aria-hidden weight="bold" className="size-3.5" />
								{t("search.plan.browse")}
							</button>
						)
					}
				/>
			)}
		</SideCard>
	);
}
