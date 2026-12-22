import { HourglassSimpleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SideCard from "./SideCard.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type PlanToWatchProps = {
	mode: Mode;
};

/**
 * Plan to Watch / Read on Search (F67). The list is the library's `planning` status in the user's order (`plan_order`).
 *
 * Trap: nothing feeds it yet. The library and its Plan button arrive with M08, so this shows the empty state and never invents covers.
 * The card folds only once it holds series (`collapsible`): an empty one has nothing to put away.
 *
 * @example
 * ```tsx
 * <PlanToWatch mode="anime" />
 * ```
 */
export default function PlanToWatch({ mode }: PlanToWatchProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const verb = mode === "anime" ? "watch" : "read";
	/** Series in the plan. None until M08 fills the list. */
	const planned = 0;

	return (
		<SideCard id={`plan-${mode}`} title={t(`search.plan.title.${verb}`)} collapsible={planned > 0}>
			<div className="flex items-start gap-3 pt-3">
				<span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-primary/10 text-primary">
					<HourglassSimpleIcon weight="duotone" className="size-5" />
				</span>
				<p className="text-[14px] leading-relaxed text-muted-foreground">{t(`search.plan.empty.${verb}`)}</p>
			</div>
		</SideCard>
	);
}
