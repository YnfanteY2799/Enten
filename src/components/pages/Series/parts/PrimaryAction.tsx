import { CheckCircleIcon, DownloadSimpleIcon, FolderOpenIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import useUnitFraction from "../utils/useUnitFraction.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { PILL, PRIMARY } from "./card.ts";
import { Link } from "react-router";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { ReactNode } from "react";

/**
 * Where to go on: get the next episode or chapter, see how far its download is, or open the file that is already here.
 *
 * ponytail: *Play* takes the place of *Show the file* once M08's player is in (task 6), and *Read* with the reader (M10).
 *
 * @example
 * ```tsx
 * <PrimaryAction page={page} />
 * ```
 */
export default function PrimaryAction({ page, compact = false }: { page: SeriesPageModel; compact?: boolean }): ReactNode {
	// Hooks
	const t = useT();
	const fraction = useUnitFraction(page.next?.download ?? null);

	// Constants
	const { next, finding, getUnit, units, detail } = page;
	const size = compact && "h-9 px-4 text-[13.5px]";

	if (!next) {
		return units.length > 0 && page.done > 0 ? (
			<span className={cn("inline-flex h-11 items-center gap-2 text-[14.5px] font-semibold", size)}>
				<CheckCircleIcon aria-hidden weight="fill" className="size-5 text-primary" />
				{t(page.done >= units.length ? "series.primary.finished" : "series.primary.upToDate")}
			</span>
		) : null;
	}

	const unit = unitName(next, t);
	if (next.download) {
		return (
			<Link to={next.download.kind === "torrent" ? `/Downloads?t=${next.download.id}` : "/Downloads"} className={cn(FOCUS_RING, PILL, size)}>
				<DownloadSimpleIcon aria-hidden weight="bold" className="size-4" />
				{t("series.primary.coming", { unit, percent: Math.round(fraction * 100) })}
			</Link>
		);
	}
	const { file } = next;
	if (file && !file.missing) {
		return (
			<button type="button" onClick={(): void => void revealFiles(file.path, t("series.file.gone"))} className={cn(FOCUS_RING, PRIMARY, size)}>
				<FolderOpenIcon aria-hidden weight="bold" className="size-4.5" />
				{t("series.primary.show", { unit })}
			</button>
		);
	}
	const busy = finding === next.id;
	return (
		<button type="button" aria-disabled={busy} onClick={(): void => void getUnit(next)} className={cn(FOCUS_RING, PRIMARY, size)}>
			{busy ? (
				<SpinnerGapIcon aria-hidden weight="bold" className="size-4.5 motion-safe:animate-spin" />
			) : (
				<DownloadSimpleIcon aria-hidden weight="bold" className="size-4.5" />
			)}
			{t(busy ? "series.primary.finding" : "series.primary.get", { unit, mode: detail.mode })}
		</button>
	);
}
