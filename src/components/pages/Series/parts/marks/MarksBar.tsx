import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { gapsText } from "@/components/pages/Library/utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { MARKERS } from "../../utils/marks.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import useMarks from "../../utils/useMarks.ts";
import MarkStrip from "./MarkStrip.tsx";
import MarkTag from "./MarkTag.tsx";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { UnitMarker } from "@/api/Library/index.ts";

/** Runs of numbers that are named. The rest are only counted. */
const NAMED = 8;

/**
 * Above the episodes: which ones are canon and which are filler or a recap, as a strip and with counts, and whether those are passed over
 * (F27, F76). Pressing a kind says its numbers. Nothing while no episode has a mark.
 *
 * @example
 * ```tsx
 * <MarksBar page={page} />
 * ```
 */
export default function MarksBar({ page }: { page: SeriesPageModel }): ReactNode {
	const { units, detail, next } = page;

	// State
	const [picked, setPicked] = useState<UnitMarker | null>(null);

	// Hooks
	const t = useT();
	const [, patchParams] = useUrlParams();
	const { skips, setSkips } = useMarks(page);

	// Constants
	const kinds = MARKERS.map((marker) => ({ marker, numbers: units.filter((unit) => unit.marker === marker).map(({ number }) => number) })).filter(
		({ numbers }) => numbers.length > 0,
	);
	const open = kinds.find(({ marker }) => marker === picked);
	if (kinds.length === 0 || detail.mode !== "anime") return null;

	return (
		<section aria-label={t("series.marks.title")} className="mb-5">
			<MarkStrip units={units} only={open?.marker} next={next?.kind === "episode" ? next.number : null} />
			<div className="mt-2.5 flex flex-wrap items-center gap-x-1 gap-y-2">
				{kinds.map(({ marker, numbers }) => (
					<button
						key={marker}
						type="button"
						aria-pressed={marker === picked}
						onClick={(): void => setPicked((prev) => (prev === marker ? null : marker))}
						className={cn(
							FOCUS_RING,
							"-ms-1.5 me-1.5 inline-flex h-8 items-center gap-1.5 rounded-full px-1.5 text-[13px] font-medium tabular-nums transition-colors hover:bg-foreground/7",
							marker === picked && "bg-foreground/10",
						)}
					>
						<MarkTag marker={marker} />
						{numbers.length}
					</button>
				))}
				<button
					type="button"
					onClick={(): void => patchParams({ guide: "1" })}
					className={cn(
						FOCUS_RING,
						"inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-foreground/75 hover:bg-foreground/7 hover:text-foreground",
					)}
				>
					<PencilSimpleIcon aria-hidden weight="bold" className="size-3.5" />
					{t("series.marks.edit")}
				</button>
				<span className="ms-auto flex items-center gap-2.5 text-[13px] font-medium">
					<span aria-hidden>{t("series.marks.skip")}</span>
					<Switch checked={skips} ariaLabel={t("series.marks.skip")} onCheckedChange={setSkips} />
				</span>
			</div>
			<p role="status" className={cn("text-[13.5px] text-muted-foreground tabular-nums", open && "mt-1.5")}>
				{open && gapsText({ gaps: open.numbers, counted: "episode" }, t, NAMED)}
			</p>
		</section>
	);
}
