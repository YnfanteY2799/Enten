import { ArrowsLeftRightIcon, ArrowUpIcon, CaretDownIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { MoreButton } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import RefreshIcon from "@/components/ui/dither/RefreshIcon.tsx";
import { RELEASE_SORTS, sortReleases, type ReleaseSort } from "../utils/releaseSort.ts";
import { isAlike, shortName, type Release } from "../utils/releases.ts";
import { readChoice, writeChoice } from "@/utils/functions/flags.ts";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { unitLabel } from "../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import { CARD, EYEBROW } from "./card.ts";
import ReleasesLoading from "./ReleasesLoading.tsx";
import ReleaseTools from "./ReleaseTools.tsx";
import SmoothHeight from "./SmoothHeight.tsx";
import ReleaseList from "./ReleaseList.tsx";
import { FoldButton } from "./FoldCard.tsx";
import UnitMenu from "./UnitMenu.tsx";
import { Link } from "react-router";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { LibraryFile } from "@/api/Library/index.ts";
import type { SideColumn } from "../utils/useSideColumn.ts";

type ReleaseOptionsProps = { page: SeriesPageModel; side: SideColumn; onShare: (file: LibraryFile) => void };

/** Rows before *Show all*. */
const SHOWN = 5;
const SORT_KEY = "enten.series.releases.sort";

const named = ({ parsed, hit }: Release): { parsed: Release["parsed"]; name: string } => ({ parsed, name: hit.title });

const WIDE_BUTTON = cn(
	FOCUS_RING,
	"flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-[18px] border border-border/70 px-3 text-[13.5px] font-semibold whitespace-nowrap transition-colors hover:bg-foreground/5",
);

const LINK = cn(
	FOCUS_RING,
	"inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-[13.5px] font-semibold transition-colors hover:bg-foreground/5",
);

/**
 * *Release options*: what the sources have of the picked episode, chapter or volume, the best first, each with *Get*. The one you have is on
 * top of them, with *Play*, and while it is one of them the others wait behind *Other versions*: whoever has the episode mostly comes to play it.
 *
 * @example
 * ```tsx
 * <ReleaseOptions page={page} side={side} onShare={setSharing} />
 * ```
 */
export default function ReleaseOptions({ page, side, onShare }: ReleaseOptionsProps): ReactNode {
	const { detail, selected, releases, allReleases, releasesState, askAgain, mine, compare, onlySources, setOnlySources } = page;
	const { mode, series } = detail;

	// State
	const [all, setAll] = useState<boolean>(false);
	/** The unit whose other versions are asked for. Another one begins with its own again. */
	const [othersOf, setOthersOf] = useState<number | null>(null);
	const [sort, setSort] = useState<ReleaseSort>(() => readChoice(SORT_KEY, RELEASE_SORTS, "best"));

	// Hooks
	const t = useT();

	// Constants
	const name = selected ? unitLabel(selected, t) : t("series.releases.everything");
	const title = selected && page.titleOf(selected);
	const has = Boolean(selected?.file && !selected.file.missing);
	// The one that is here never hides behind *Show all*.
	const held = releases.filter(({ key }) => mine.has(key));
	const others = sortReleases(
		releases.filter(({ key }) => !mine.has(key)),
		sort,
	);
	const tucks = has && held.length > 0 && others.length > 0;
	const apart = othersOf !== null && othersOf === selected?.id;
	const tucked = tucks && !apart;
	const sorted = [...held, ...others];
	const shown = tucked ? held : all ? sorted : sorted.slice(0, Math.max(SHOWN, held.length));
	const asking = releasesState === "asking";
	const open = !side.folded.has("releases");
	const ready = releasesState === "ready";
	// While they are asked about something that is here nobody knows yet, and the row would come only to go again.
	const tools = releasesState !== "off" && !(ready && tucked) && !(asking && has && !apart);
	const [top] = allReleases;
	const better = top && held.length > 0 && !held.some((one) => one === top || isAlike(named(one), named(top))) ? shortName(top.parsed, top.hit.title) : null;
	const compares = selected && ready && allReleases.length + (selected.file && mine.size === 0 ? 1 : 0) > 1;
	const search = `/Search?q=${encodeURIComponent([series.titleRomaji ?? series.title, selected ? String(selected.number).padStart(2, "0") : ""].join(" ").trim())}`;

	// Functions
	function changeSort(next: ReleaseSort): void {
		setSort(next);
		writeChoice(SORT_KEY, next);
	}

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
				return <ReleasesLoading />;
			case "failed":
				return <p className="px-3 pb-3 text-[14px] text-foreground/80">{t("series.releases.failed")}</p>;
			default:
				if (releases.length > 0) return <ReleaseList page={page} shown={shown} releases={releases} name={name} />;
				return (
					<div className="px-3 pt-1 pb-3 text-[14px] text-foreground/80">
						<p>
							{t(
								allReleases.length > 0
									? "series.releases.noneQuality"
									: selected?.state === "upcoming"
										? "series.releases.upcoming"
										: onlySources.length > 0
											? "series.releases.nonePicked"
											: "series.releases.none",
								{ unit: name },
							)}
						</p>
						<div className="mt-3 flex flex-wrap gap-2">
							{onlySources.length > 0 && allReleases.length === 0 && (
								<button type="button" onClick={(): void => setOnlySources([])} className={LINK}>
									{t("search.sources.askAll")}
								</button>
							)}
							<Link to={search} className={LINK}>
								<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
								{t("series.more.search")}
							</Link>
						</div>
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
						{releasesState === "ready" && releases.length > 0 && <span className="tabular-nums"> · {releases.length}</span>}
					</h2>
					<p className="truncate font-heading text-[19px] font-semibold">{name}</p>
					{title && (
						<p title={title} className="truncate text-[13px] text-muted-foreground">
							{title}
						</p>
					)}
				</div>
				<div className="flex items-center">
					{releasesState !== "off" && (
						<button
							type="button"
							onClick={askAgain}
							aria-disabled={asking}
							title={t("series.releases.again")}
							aria-label={t("series.releases.again")}
							className={cn(
								FOCUS_RING,
								"grid size-9 place-items-center rounded-full text-foreground/60 hover:bg-foreground/8 hover:text-foreground aria-disabled:text-primary",
							)}
						>
							<RefreshIcon busy={asking} className="size-4" />
						</button>
					)}
					{selected && (
						<MoreButton name={name} busy={false}>
							<UnitMenu page={page} unit={selected} onShare={onShare} />
						</MoreButton>
					)}
					<FoldButton id="releases" side={side} name={t("series.releases")} controls="series-releases-body" />
				</div>
			</header>
			<Fold open={open}>
				<div id="series-releases-body">
					<Fold open={tools}>
						<ReleaseTools page={page} count={releases.length} sort={sort} onSort={changeSort} />
					</Fold>
					<SmoothHeight token={`${releasesState} ${shown.map(({ key }) => key).join(" ")}`}>{body()}</SmoothHeight>
					{ready && tucked && better && (
						<p className="flex items-center gap-1.5 px-3 pt-2 pb-1 text-[13px] text-muted-foreground">
							<ArrowUpIcon aria-hidden weight="bold" className="size-3.5 shrink-0 text-primary" />
							{t("series.releases.better", { name: better })}
						</p>
					)}
					{ready && !tucked && sorted.length > SHOWN && (
						<button
							type="button"
							aria-expanded={all}
							onClick={(): void => setAll((prev) => !prev)}
							className={cn(FOCUS_RING, "mt-1 h-9 w-full rounded-[14px] text-[13.5px] font-semibold text-primary hover:bg-foreground/5")}
						>
							{all ? t("series.releases.fewer") : t("series.releases.all", { count: releases.length })}
						</button>
					)}
					{((ready && tucks) || compares) && (
						<div className="mt-1.5 flex gap-1.5">
							{ready && tucks && (
								<button
									type="button"
									data-others
									aria-expanded={apart}
									onClick={(): void => setOthersOf(apart ? null : (selected?.id ?? null))}
									className={cn(WIDE_BUTTON, "flex-[1.5]")}
								>
									<span className="truncate">{apart ? t("series.releases.onlyMine") : t("series.releases.others", { count: others.length })}</span>
									<CaretDownIcon
										aria-hidden
										weight="bold"
										className={cn("size-3.5 shrink-0 opacity-60 transition-[rotate] duration-300 motion-reduce:transition-none", apart && "rotate-180")}
									/>
								</button>
							)}
							{compares && (
								<button
									type="button"
									data-compare
									onClick={(): void => compare(selected)}
									title={tucks ? t("series.compare.withBest") : undefined}
									aria-label={tucks ? t("series.compare.withBest") : undefined}
									className={WIDE_BUTTON}
								>
									<ArrowsLeftRightIcon aria-hidden weight="bold" className="size-4 shrink-0" />
									{t(tucks ? "series.compare.short" : has ? "series.compare.withBest" : "series.compare")}
								</button>
							)}
						</div>
					)}
				</div>
			</Fold>
		</section>
	);
}
