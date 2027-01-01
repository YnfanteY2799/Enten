import { countText, factsText, gapsText, genresText, nextText } from "../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import MarkChips from "./MarkChips.tsx";
import { StarIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { LibraryShow } from "@/stores/settingsStore.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";
import type { IntlState } from "@/utils/i18n/types.ts";

type CardFactsProps = {
	item: LibraryItem;
	show: ReadonlyArray<LibraryShow>;
	/** White on artwork. */
	onArt?: boolean;
	/** Everything on one line, as in the list. */
	line?: boolean;
	className?: string;
};

/** Each line that is asked for. One with nothing to say is empty. */
function linesOf(item: LibraryItem, show: ReadonlyArray<LibraryShow>, words: IntlState): Record<"where" | "facts" | "genres" | "gaps", string> {
	const { t } = words;
	const next = show.includes("next") ? nextText(item, words) : "";
	// "Finished" and "24/24" say the same.
	const count = show.includes("count") ? countText(item, t) : "";
	return {
		where: [next, count].filter(Boolean).join(" · "),
		facts: show.includes("facts") ? factsText(item, t) : "",
		genres: show.includes("genres") ? genresText(item, t) : "",
		gaps: item.gaps.length > 0 ? t("library.gaps.card", { list: gapsText(item, t) }) : "",
	};
}

/**
 * What a card says under its title: where to go on and how far along, your score and what it is, then its genres. A line with nothing on it is not there.
 *
 * @example
 * ```tsx
 * <CardFacts item={item} show={["next", "facts", "score"]} />
 * ```
 */
export default function CardFacts({ item, show, onArt = false, line = false, className }: CardFactsProps): ReactNode {
	// Hooks
	const words = useIntl();
	const { t, intl } = words;

	// Constants
	const { score } = item;
	const { where, facts, genres, gaps } = linesOf(item, show, words);
	const marks = show.includes("marks") ? item.marks : [];
	const star = show.includes("score") && score !== null;
	const gapsTone = onArt ? "text-amber-200" : "text-(--facts,var(--color-amber-700)) dark:text-(--facts,var(--color-amber-300))";
	const tone = onArt ? "text-white/85" : "text-muted-foreground";

	// Functions
	function renderAbout(about: string): ReactNode {
		return (
			<>
				{star && (
					<span className={cn("inline-flex shrink-0 items-center gap-1 font-medium", onArt ? "text-white" : "text-(--facts,var(--foreground))")}>
						<StarIcon aria-hidden weight="fill" className={cn("size-3", onArt ? "text-amber-300" : "text-amber-500")} />
						<span className="sr-only">{t("library.score.label")}</span>
						{intl.formatNumber(score)}
					</span>
				)}
				{about && <span className="truncate">{about}</span>}
			</>
		);
	}

	if (line)
		return (
			<span className={cn("flex min-w-0 items-center gap-2.5 text-[12.5px] tabular-nums", tone, className)}>
				{where && <span className="shrink-0">{where}</span>}
				{gaps && <span className={cn("shrink-0", gapsTone)}>{gaps}</span>}
				{renderAbout([facts, genres].filter(Boolean).join(" · "))}
				<MarkChips marks={marks} most={3} onArt={onArt} className="shrink-0 flex-nowrap" />
			</span>
		);

	return (
		<span className={cn("block min-w-0 text-[12.5px] leading-snug tabular-nums empty:hidden", tone, className)}>
			{where && <span className="block truncate">{where}</span>}
			{gaps && (
				<span title={gaps} className={cn("block truncate", gapsTone)}>
					{gaps}
				</span>
			)}
			{(star || facts) && <span className="flex min-w-0 items-center gap-2">{renderAbout(facts)}</span>}
			{genres && <span className="block truncate">{genres}</span>}
			<MarkChips marks={marks} most={3} onArt={onArt} className="mt-1 h-5 overflow-hidden" />
		</span>
	);
}
