import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { DownloadSimpleIcon, FolderOpenIcon } from "@phosphor-icons/react";
import MarkChips from "@/components/pages/Library/parts/MarkChips.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { EYEBROW, PRIMARY } from "./card.ts";
import FactRows from "./FactRows.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type DiskFactsProps = {
	page: SeriesPageModel;
	/** The files that are here, without extras. */
	files: ReadonlyArray<LibraryFile>;
	/** All that are here. */
	count: number;
	onGetMissing: () => void;
};

/** The words of a list with how often each comes, the most common first: "1080p", or "1080p (12), 720p (1)". */
function tally(words: ReadonlyArray<string | null>): string | null {
	const counts = new Map<string, number>();
	for (const word of words) if (word) counts.set(word, (counts.get(word) ?? 0) + 1);
	const sorted = [...counts].sort((a, b) => b[1] - a[1]);
	if (sorted.length < 2) return sorted[0]?.[0] ?? null;
	return sorted.map(([word, count]) => `${word} (${String(count)})`).join(", ");
}

/**
 * What of the series is on this computer: how much of it, what it is made of, its folder, and *Get missing*.
 *
 * @example
 * ```tsx
 * <DiskFacts page={page} files={files} count={files.length} onGetMissing={getMissing} />
 * ```
 */
export default function DiskFacts({ page, files, count, onGetMissing }: DiskFactsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { detail, item, units, missing, releasesState } = page;
	const { bytes, counted, folder } = detail;
	const out = units.filter((unit) => unit.state !== "upcoming");
	const here = out.filter(({ file }) => file && !file.missing).length;
	const some = out.length > 0 && here > 0;
	const onDisk = count === 0 ? t("series.disk.none") : t("series.disk.some", { size: formatSizeBytes(bytes), count });

	return (
		<div>
			<h3 className={EYEBROW}>{t("series.disk")}</h3>
			<div className="mt-1.5 flex items-center justify-between gap-3">
				<p className="text-[14.5px] font-semibold tabular-nums">{onDisk}</p>
				{some && <p className="shrink-0 text-[13px] text-muted-foreground tabular-nums">{t("series.disk.of", { here, total: out.length })}</p>}
			</div>
			{some && (
				<span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-foreground/12">
					<span
						className="block size-full origin-left rounded-full bg-primary transition-transform duration-500"
						style={{ transform: `scaleX(${String(here / out.length)})` }}
					/>
				</span>
			)}
			<MarkChips marks={item?.marks ?? []} className="mt-3" />
			<div className="mt-2 empty:hidden">
				<FactRows
					rows={[
						["quality", tally(files.map(({ resolution }) => resolution))],
						["group", tally(files.map(({ group }) => group))],
					]}
				/>
			</div>
			{folder && (
				<button
					type="button"
					title={folder}
					disabled={!files[0]}
					onClick={(): void => void (files[0] && revealFiles(files[0].path, t("series.file.gone")))}
					className={cn(
						FOCUS_RING,
						"mt-2 flex w-full items-center gap-2.5 rounded-[14px] bg-foreground/5 px-3 py-2 text-left transition-colors enabled:hover:bg-foreground/10",
					)}
				>
					<FolderOpenIcon aria-hidden weight="bold" className="size-4 shrink-0 text-muted-foreground" />
					<span className="sr-only">{t("series.more.folder")}: </span>
					<span className="min-w-0 truncate font-mono text-[12px] [direction:rtl]">
						<bdi>{folder}</bdi>
					</span>
				</button>
			)}
			{missing.length > 0 && releasesState !== "off" && (
				<button type="button" onClick={onGetMissing} className={cn(FOCUS_RING, PRIMARY, "mt-3 h-10 w-full justify-center text-[14px]")}>
					<DownloadSimpleIcon aria-hidden weight="bold" className="size-4 shrink-0" />
					{t("series.missing.get", { kind: counted, count: missing.length })}
				</button>
			)}
		</div>
	);
}
