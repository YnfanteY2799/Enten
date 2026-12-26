import { ArrowClockwiseIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { MoreButton } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { QUALITIES, type ReleaseQuality } from "../utils/releases.ts";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import { CARD, EYEBROW } from "./card.ts";
import ReleaseRow from "./ReleaseRow.tsx";
import UnitMenu from "./UnitMenu.tsx";
import { Link } from "react-router";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { Comparison } from "../utils/useComparison.ts";

type ReleaseOptionsProps = { page: SeriesPageModel; comparison: Comparison; onShare: (file: LibraryFile) => void };

/** Rows before *Show all*. */
const SHOWN = 5;

const LINK = cn(
	FOCUS_RING,
	"inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-[13.5px] font-semibold transition-colors hover:bg-foreground/5",
);

/**
 * *Release options*: what the sources have of the picked episode, chapter or volume, the best first, each with *Get*.
 *
 * @example
 * ```tsx
 * <ReleaseOptions page={page} comparison={comparison} onShare={setSharing} />
 * ```
 */
export default function ReleaseOptions({ page, comparison, onShare }: ReleaseOptionsProps): ReactNode {
	const { detail, selected, releases, allReleases, releasesState, quality, setQuality, get, askAgain } = page;
	const { mode, series } = detail;

	// State
	const [all, setAll] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const name = selected ? unitLabel(selected, t) : t("series.releases.everything");
	const shown = all ? releases : releases.slice(0, SHOWN);
	const most = releases.reduce((top, { hit }) => Math.max(top, hit.seeders ?? 0), 0);
	const search = `/Search?q=${encodeURIComponent([series.titleRomaji ?? series.title, selected ? String(selected.number).padStart(2, "0") : ""].join(" ").trim())}`;

	// Functions
	function body(): ReactNode {
		switch (releasesState) {
			case "off":
				return (
					<div className="px-3 pt-1 pb-3 text-[14px] text-foreground/80">
						<p>{t("series.releases.off", { mode })}</p>
						<Link to="/Sources" className={cn(LINK, "mt-3")}>
							{t("series.releases.sources")}
						</Link>
					</div>
				);
			case "asking":
				return (
					<div role="status" aria-label={t("series.releases.asking")} className="flex flex-col gap-2 px-1 pb-2">
						{[0, 1, 2].map((index) => (
							<DitherCard key={index} index={index} className="aspect-auto h-18 rounded-[18px]" />
						))}
						<p aria-hidden className="px-2 text-[13px] text-muted-foreground">
							{t("series.releases.asking")}
						</p>
					</div>
				);
			case "failed":
				return <p className="px-3 pb-3 text-[14px] text-foreground/80">{t("series.releases.failed")}</p>;
			default:
				if (releases.length > 0)
					return (
						<ul aria-label={t("series.releases.of", { unit: name })} className="m-0 flex list-none flex-col p-0">
							{shown.map((release, index) => (
								<ReleaseRow
									key={release.key}
									get={get}
									mode={mode}
									most={most}
									release={release}
									best={index === 0 && releases.length > 1 && (release.hit.seeders ?? 0) > 0}
									comparing={comparison.open ? { on: comparison.has(release), toggle: () => comparison.toggle(release) } : undefined}
								/>
							))}
						</ul>
					);
				return (
					<div className="px-3 pt-1 pb-3 text-[14px] text-foreground/80">
						<p>
							{t(
								allReleases.length > 0 ? "series.releases.noneQuality" : selected?.state === "upcoming" ? "series.releases.upcoming" : "series.releases.none",
								{ unit: name },
							)}
						</p>
						<Link to={search} className={cn(LINK, "mt-3")}>
							<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
							{t("series.more.search")}
						</Link>
					</div>
				);
		}
	}

	return (
		<section id="series-releases" aria-labelledby="series-releases-title" className={cn(CARD, "p-2")}>
			<header className="flex flex-wrap items-center gap-x-2 gap-y-2.5 px-2.5 pt-2 pb-2">
				<div className="min-w-0 flex-1">
					<h2 id="series-releases-title" className={EYEBROW}>
						{t("series.releases")}
					</h2>
					<p className="truncate font-heading text-[19px] font-semibold">{name}</p>
					{selected?.title && (
						<p title={selected.title} className="truncate text-[13px] text-muted-foreground">
							{selected.title}
						</p>
					)}
				</div>
				<div className="flex items-center">
					{releasesState !== "off" && (
						<button
							type="button"
							onClick={askAgain}
							title={t("series.releases.again")}
							aria-label={t("series.releases.again")}
							className={cn(FOCUS_RING, "grid size-9 place-items-center rounded-full text-foreground/60 hover:bg-foreground/8 hover:text-foreground")}
						>
							<ArrowClockwiseIcon aria-hidden weight="bold" className="size-4" />
						</button>
					)}
					{selected && (
						<MoreButton name={name} busy={false}>
							<UnitMenu page={page} unit={selected} onShare={onShare} />
						</MoreButton>
					)}
				</div>
				{/* A line of its own: beside the title it left the title no room. */}
				<span aria-hidden className="h-0 basis-full" />
				{releasesState !== "off" && (
					<Segmented<ReleaseQuality>
						size="xs"
						className="mr-auto"
						value={quality}
						onValueChange={setQuality}
						aria-label={t("series.releases.quality")}
						options={QUALITIES[mode].map((value) => ({ value, label: t(`series.quality.${value}`) }))}
					/>
				)}
			</header>
			{body()}
			{releases.length > SHOWN && releasesState === "ready" && (
				<button
					type="button"
					aria-expanded={all}
					onClick={(): void => setAll((prev) => !prev)}
					className={cn(FOCUS_RING, "mt-1 h-9 w-full rounded-[14px] text-[13.5px] font-semibold text-primary hover:bg-foreground/5")}
				>
					{all ? t("series.releases.fewer") : t("series.releases.all", { count: releases.length })}
				</button>
			)}
		</section>
	);
}
