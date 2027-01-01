import { ArrowUpIcon, CaretDownIcon, CheckIcon, SealCheckIcon } from "@phosphor-icons/react";
import { formatAge, formatUnitTag, qualityTags } from "@/components/pages/Search/utils/index.ts";
import LanguageBadges from "@/components/pages/Search/parts/LanguageBadges.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { isPack, type Release } from "../utils/releases.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import ReleaseAction from "./ReleaseAction.tsx";
import ReleaseMore from "./ReleaseMore.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import { useState, type ReactNode } from "react";

type ReleaseRowProps = {
	page: SeriesPageModel;
	release: Release;
	/** The file of it that is here. The row stands out then, and says *Play*. */
	file: LibraryFile | undefined;
	/** The first of the list. */
	best?: boolean;
	/** The most seeders in the list: the bars are measured against it. */
	most: number;
};

const TAG = "inline-flex h-5 items-center rounded-md bg-foreground/8 px-1.5 text-[11.5px] font-medium text-foreground/85";

/** What it is, in small marks. */
function ReleaseTags({ release, mode, mine, best }: { release: Release; mode: Mode; mine: boolean; best: boolean }): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { hit, parsed } = release;
	const digital = mode === "manga" ? (/digital/i.test(hit.title) ? "digital" : "scan") : null;
	const range = formatUnitTag(parsed, mode, t);

	return (
		<span className="mt-1 flex flex-wrap items-center gap-1">
			{mine && (
				<span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 text-[10.5px] leading-5 font-bold tracking-wide text-primary-foreground uppercase">
					<CheckIcon aria-hidden weight="bold" className="size-2.5" />
					{t("series.releases.mine")}
				</span>
			)}
			{best && (
				<span className="shrink-0 rounded-full bg-primary/15 px-2 text-[10.5px] leading-5 font-bold tracking-wide text-primary uppercase">
					{t("series.releases.best")}
				</span>
			)}
			{isPack(release) && <span className={cn(TAG, "bg-primary/12 text-primary")}>{range ?? t("series.releases.pack")}</span>}
			{digital && <span className={TAG}>{t(`series.quality.${digital}`)}</span>}
			{qualityTags(parsed).map((tag) => (
				<span key={tag} className={TAG}>
					{tag}
				</span>
			))}
			<LanguageBadges languages={parsed.languages} />
		</span>
	);
}

/** Its size, how many share it beside the most of the list, and its age. */
function ReleaseFacts({ hit, most }: { hit: Release["hit"]; most: number }): ReactNode {
	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const { seeders, sizeBytes, publishedUnix } = hit;
	const age = formatAge(publishedUnix, Date.now() / 1000);

	return (
		<div className="mt-1.5 flex items-center gap-3 text-[12.5px] text-muted-foreground tabular-nums">
			<span className="w-16 shrink-0">{sizeBytes === null ? "–" : formatSizeBytes(sizeBytes)}</span>
			<span aria-hidden className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/12">
				<span
					className="block size-full origin-left rounded-full bg-emerald-600 transition-[scale] duration-700 ease-out dark:bg-emerald-500 motion-safe:starting:scale-x-0"
					style={{ transform: `scaleX(${String(most > 0 ? Math.sqrt((seeders ?? 0) / most) : 0)})` }}
				/>
			</span>
			<span
				title={t("series.compare.seeders")}
				className={cn("inline-flex items-center gap-0.5 font-medium", seeders ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}
			>
				<ArrowUpIcon aria-hidden weight="bold" className="size-3" />
				<span className="sr-only">{t("series.compare.seeders")}:</span>
				{seeders === null ? "?" : intl.formatNumber(seeders)}
			</span>
			{age && <span className="w-8 text-right">{age}</span>}
		</div>
	);
}

/**
 * One release in the picker: its group, what it is, its size, how many share it, and *Get* or, when it is here, *Play*. A press opens it for more.
 *
 * @example
 * ```tsx
 * <ReleaseRow page={page} release={release} file={mine.get(release.key)} most={1840} best />
 * ```
 */
export default function ReleaseRow({ page, release, file, best = false, most }: ReleaseRowProps): ReactNode {
	// State
	const [open, setOpen] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const { get } = page;
	const { hit, parsed, key } = release;
	const { trusted, title } = hit;
	const note = get.errors[key] ?? get.notes[key];

	return (
		<li
			data-unit={key}
			data-release={key}
			data-mine={file ? "" : undefined}
			className={cn(
				"group/release flex flex-col rounded-[18px] px-3 py-2.5 transition-colors",
				file ? "bg-primary/10 ring-1 ring-primary/45 ring-inset hover:bg-primary/14" : open ? "bg-foreground/5" : "hover:bg-foreground/4",
			)}
		>
			<div className="flex items-center gap-2">
				<button
					type="button"
					onClick={(): void => setOpen((prev) => !prev)}
					aria-expanded={open}
					className={cn(FOCUS_RING, "min-w-0 flex-1 rounded-lg text-left")}
				>
					<span title={title} className="flex items-center gap-1.5 text-[14.5px] font-semibold">
						<span className="truncate">{parsed.group ?? title}</span>
						{trusted && <SealCheckIcon aria-label={t("search.row.trusted")} weight="fill" className="size-4 shrink-0 text-primary" />}
						<CaretDownIcon
							aria-hidden
							weight="bold"
							className={cn(
								"size-3 shrink-0 opacity-0 transition-[opacity,rotate] duration-200 group-focus-within/release:opacity-60 group-hover/release:opacity-60 motion-reduce:transition-none",
								open && "rotate-180 opacity-60",
							)}
						/>
					</span>
					<ReleaseTags release={release} mode={page.detail.mode} mine={file !== undefined} best={best} />
				</button>
				<ReleaseAction page={page} release={release} file={file} />
			</div>
			<ReleaseFacts hit={hit} most={most} />
			{note && (
				<p role="status" className={cn("mt-1.5 text-[12.5px]", get.errors[key] ? "text-destructive" : "text-muted-foreground")}>
					{note}
				</p>
			)}
			<Fold open={open}>
				<div className="pt-2.5">
					<ReleaseMore hit={hit} sources={page.sources} />
				</div>
			</Fold>
		</li>
	);
}
