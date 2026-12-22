import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { CompassIcon, ListNumbersIcon } from "@phosphor-icons/react";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { SEARCH_FACES } from "../utils/emptyFaces.ts";
import SideCard from "./SideCard.tsx";
import PlanShelf from "./PlanShelf.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type PlanToWatchProps = {
	mode: Mode;
	/** Takes the reader to *Wander by genre*. Leave out where it is not on the page (while results show, outside the app). */
	onBrowse?: () => void;
};

/**
 * Plan to Watch / Read on Search (F67). The list is the library's `planning` status in the user's order (`plan_order`).
 *
 * Empty, it shows the shelf the series will stand on (numbered places in dithered ink), a face, what goes here and a way to find something:
 * *Browse by genre*, when that section is on the page.
 * Trap: nothing feeds it yet. The library and its Plan button arrive with M08, so this shows the empty state and never invents covers.
 * The card folds only once it holds series (`collapsible`): an empty one has nothing to put away.
 *
 * @example
 * ```tsx
 * <PlanToWatch mode="anime" onBrowse={showGenres} />
 * ```
 */
export default function PlanToWatch({ mode, onBrowse }: PlanToWatchProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const verb = mode === "anime" ? "watch" : "read";
	/** Series in the plan. None until M08 fills the list. */
	const planned = 0;

	return (
		<SideCard id={`plan-${mode}`} title={t(`search.plan.title.${verb}`)} icon={ListNumbersIcon} mark="予定" collapsible={planned > 0}>
			<div className="pt-4">
				<PlanShelf />
			</div>
			<KaomojiEmpty
				compact
				key={mode}
				faces={SEARCH_FACES.plan}
				kind={`search-plan-${mode}`}
				line={t("search.plan.empty")}
				hint={t(`search.plan.emptyHint.${verb}`)}
				className="pt-4"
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
		</SideCard>
	);
}
