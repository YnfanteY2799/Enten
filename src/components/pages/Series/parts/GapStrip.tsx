import { MagnifyingGlassIcon, PuzzlePieceIcon } from "@phosphor-icons/react";
import { gapsText } from "@/components/pages/Library/utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * Above the episodes: which numbers are left out in the middle, with *Find* for only those (D-93). Nothing while there is no gap.
 *
 * @example
 * ```tsx
 * <GapStrip page={page} />
 * ```
 */
export default function GapStrip({ page }: { page: SeriesPageModel }): ReactNode {
	const { gaps, detail, releasesState } = page;

	// Hooks
	const t = useT();
	const [, patchParams] = useUrlParams();

	if (gaps.length === 0) return null;

	return (
		<div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] bg-amber-500/10 px-4 py-2.5">
			<PuzzlePieceIcon aria-hidden weight="duotone" className="size-5 shrink-0 text-amber-700 dark:text-amber-300" />
			<p className="min-w-0 flex-1 text-[14px] tabular-nums">
				{t("library.gaps.card", { list: gapsText({ gaps: gaps.map(({ number }) => number), counted: detail.counted }, t, 6) })}
			</p>
			{releasesState !== "off" && (
				<button
					type="button"
					onClick={(): void => patchParams({ get: "gaps" })}
					className={cn(
						FOCUS_RING,
						"inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-foreground/8 px-3.5 text-[13px] font-semibold transition-colors hover:bg-foreground/14",
					)}
				>
					<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
					{t("series.gaps.find", { count: gaps.length })}
				</button>
			)}
		</div>
	);
}
