import useOpenSeries from "@/components/pages/Series/utils/useOpenSeries.ts";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { SparkleIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { dueText } from "../utils/words.ts";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/**
 * What someone has announced and is not out yet, the soonest first.
 *
 * @example
 * ```tsx
 * <ComingNext mode="anime" items={detail.upcoming} />
 * ```
 */
export default function ComingNext({ mode, items }: { mode: Mode; items: ReadonlyArray<SeriesCard> }): ReactNode {
	// Hooks
	const t = useT();
	const keys = useShelfKeys(items.length);
	const { open, opening } = useOpenSeries();

	if (items.length === 0) return null;

	return (
		<section aria-labelledby="person-next">
			<h2 id="person-next" className="flex items-center gap-2 font-heading text-[22px] leading-tight font-bold">
				<SparkleIcon aria-hidden weight="fill" className="size-4.5 text-primary" />
				{t("people.next")}
			</h2>
			<ul ref={keys.ref} aria-labelledby="person-next" onKeyDown={keys.onKeyDown} className="m-0 mt-4 flex list-none flex-wrap gap-3 p-0">
				{items.map((series, index) => (
					<li key={seriesKey(series)} className="max-w-full min-w-0">
						<button
							type="button"
							data-shelf-link
							aria-busy={opening === seriesKey(series)}
							tabIndex={index === keys.stop ? 0 : -1}
							onFocus={(): void => keys.onStop(index)}
							onClick={(): void => void open(series, mode)}
							className={cn(
								FOCUS_RING,
								"block max-w-80 rounded-2xl border border-border/70 bg-card px-4 py-3 text-left transition-colors hover:border-primary/45 aria-busy:opacity-60",
							)}
						>
							<span title={series.title} className="block truncate text-[14px] font-semibold">
								{series.title}
							</span>
							<span className="mt-0.5 block text-[12.5px] text-muted-foreground">{dueText(series, t)}</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}
