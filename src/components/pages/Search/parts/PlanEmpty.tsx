import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { SEARCH_FACES } from "../utils/emptyFaces.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { CompassIcon } from "@phosphor-icons/react";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type PlanEmptyProps = {
	mode: Mode;
	/** The list could not be read. */
	failed: boolean;
	/** Takes the reader to *Wander by genre*. */
	onBrowse?: () => void;
};

/**
 * *Plan to Watch* with nothing in it: a face, what goes here, and *Browse by genre* when that section is on the page.
 *
 * @example
 * ```tsx
 * <PlanEmpty mode="anime" failed={false} onBrowse={showGenres} />
 * ```
 */
export default function PlanEmpty({ mode, failed, onBrowse }: PlanEmptyProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const verb = mode === "anime" ? "watch" : "read";

	return (
		<KaomojiEmpty
			compact
			faces={SEARCH_FACES.plan}
			kind={`search-plan-${mode}`}
			line={t(failed ? "search.plan.unread" : "search.plan.empty")}
			hint={t(failed ? "search.plan.unreadHint" : `search.plan.emptyHint.${verb}`)}
			action={
				onBrowse &&
				!failed && (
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
	);
}
