import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { ListNumbersIcon } from "@phosphor-icons/react";
import useShelfKeys from "@/components/pages/Library/utils/useShelfKeys.ts";
import SortLines from "@/components/pages/Library/parts/SortLines.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import usePlanSeries from "../../utils/usePlanSeries.ts";
import useOpenSeries from "../../utils/useOpenSeries.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import useStory from "../../utils/useStory.ts";
import { around } from "../../utils/story.ts";
import { useReducedMotion } from "motion/react";
import SeriesCover from "../SeriesCover.tsx";
import SeriesTile from "../SeriesTile.tsx";
import StoryTile from "./StoryTile.tsx";
import { TILES } from "../card.ts";

import type { SeriesPageModel } from "../../utils/useSeriesPage.ts";
import type { StoryPart, LibraryItem } from "@/api/Library/index.ts";
import type { LibraryEdits } from "@/components/pages/Library/utils/useLibraryEdits.ts";
import type { Mode } from "@/types/common.ts";

/** A longer story shows this many around the one you are at, and the rest on demand. */
const MOST = 14;

const TOOL = cn(
	FOCUS_RING,
	"inline-flex h-9 items-center gap-1.5 rounded-full border border-border/70 px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors hover:bg-foreground/8 aria-disabled:opacity-60 aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background",
);

type StoryToolsProps = {
	mode: Mode;
	story: ReturnType<typeof useStory>;
	planner: ReturnType<typeof usePlanSeries>;
	/** The order is being changed. */
	ordering: boolean;
	onOrdering: (ordering: boolean) => void;
};

/** What the line shows, *Plan the rest*, and its order. */
function StoryTools({ mode, story, planner, ordering, onOrdering }: StoryToolsProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const { extras, short, setShort, missing, arrange } = story;
	const { planAll, busy } = planner;

	return (
		<div className="flex flex-wrap gap-2">
			{extras > 0 && !ordering && (
				<button type="button" aria-pressed={!short} onClick={(): void => setShort(!short)} className={TOOL}>
					{t("series.story.extras", { mode, count: extras })}
				</button>
			)}
			{missing.length > 0 && !ordering && (
				<button
					type="button"
					data-plan-rest
					title={t("series.plan.hint")}
					aria-disabled={busy !== null}
					onClick={(): void => void planAll(missing)}
					className={TOOL}
				>
					{t("series.story.rest", { count: missing.length })}
				</button>
			)}
			{ordering && (
				<button type="button" onClick={(): void => void arrange(null)} className={TOOL}>
					{t("series.story.byDate")}
				</button>
			)}
			<button type="button" aria-pressed={ordering} onClick={(): void => onOrdering(!ordering)} className={TOOL}>
				{t(ordering ? "series.story.orderDone" : "series.story.order")}
			</button>
		</div>
	);
}

/** Whether it stands in the Library with its story or on its own. */
function ApartChoice({ item, edits }: { item: LibraryItem; edits: LibraryEdits }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<p className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
			{t(item.apart ? "library.stack.isApart" : "library.stack.isJoined")}
			<button
				type="button"
				onClick={(): void => edits.setApart(item, !item.apart)}
				className={cn(FOCUS_RING, "rounded-md font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground")}
			>
				{t(item.apart ? "library.stack.back" : "library.stack.keepApart")}
			</button>
		</p>
	);
}

/**
 * *Watch order*, or *Reading order* (D-88): the whole story of a series as a line, with what you have of it. Spin-offs and other versions stand
 * apart under it.
 *
 * Trap: by date of release, or as the user put it. AniList has no order by story, so the words must not promise one.
 *
 * `?story=1` scrolls to it: the Library links here.
 *
 * @example
 * ```tsx
 * <WatchOrder page={page} />
 * ```
 */
export default function WatchOrder({ page }: { page: SeriesPageModel }): ReactNode {
	const { detail, item, edits } = page;
	const { mode, series: from } = detail;

	// Refs
	const ref = useRef<HTMLElement>(null);

	// State
	const [ordering, setOrdering] = useState<boolean>(false);
	const [whole, setWhole] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const [params, patchParams] = useUrlParams();
	const { value: prefs } = useSettingsSlice("library");
	const story = useStory(detail);
	const { line, shown, apart, itemOf, done, arrange } = story;
	const planner = usePlanSeries(detail);
	const { plan, busy } = planner;
	const { open, opening } = useOpenSeries();

	// Constants
	const here = seriesKey(from);
	const at = shown.findIndex(({ series }) => seriesKey(series) === here);
	const cut = shown.length > MOST && !whole;
	const parts = cut ? around(shown, at, MOST) : shown;
	const there = line.length > 1;
	const asked = there && params.get("story") === "1";
	// Alone in the library, it has its own card anyway.
	const canPart = prefs.groupFranchises && item !== null && (item.apart || line.filter(itemOf).length > 1);

	// Hooks
	const keys = useShelfKeys<HTMLOListElement>(parts.length);
	const apartKeys = useShelfKeys(apart.length);

	// Effects
	useEffect(() => {
		if (!asked) return;
		// The page is still coming in.
		const timer = window.setTimeout(() => {
			ref.current?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
			patchParams({ story: null });
		}, 450);
		return (): void => window.clearTimeout(timer);
	}, [asked, reduce, patchParams]);

	if (!there) return null;

	// Functions
	function facts({ series, relation }: StoryPart): string {
		return [series.format && t("library.format", { format: series.format }), series.year, relation && t("series.relation", { relation })]
			.filter(Boolean)
			.join(" · ");
	}

	function onOpen({ series }: StoryPart): void {
		if (seriesKey(series) === here) document.getElementById("enten-main")?.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
		else void open(series, mode);
	}

	return (
		<section ref={ref} aria-labelledby="series-story" className="scroll-mt-24">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-3">
				<SectionTitle id="series-story" mark="順番" icon={ListNumbersIcon}>
					{t("series.story.title", { mode })}
				</SectionTitle>
				<p className="mr-auto text-[13.5px] text-muted-foreground tabular-nums">{t("series.story.done", { done, count: shown.length })}</p>
				<StoryTools mode={mode} story={story} planner={planner} ordering={ordering} onOrdering={setOrdering} />
			</div>
			{ordering ? (
				<div className="mt-5">
					<SortLines
						hint={t("series.story.hint")}
						label={t("series.story.title", { mode })}
						onReorder={(ids): void => void arrange(ids)}
						lines={line.map((part) => ({
							id: part.anilistId,
							title: part.series.title,
							facts: facts(part),
							picture: <SeriesCover series={part.series} className="h-14 w-10 rounded-[7px] shadow-none" />,
						}))}
					/>
				</div>
			) : (
				<ol ref={keys.ref} aria-labelledby="series-story" onKeyDown={keys.onKeyDown} className={cn(TILES, "mt-6 -ml-1 overflow-x-clip pt-1 pl-1")}>
					{parts.map((part, index) => {
						const key = seriesKey(part.series);
						return (
							<StoryTile
								key={key}
								mode={mode}
								part={part}
								item={itemOf(part)}
								stop={index === keys.stop}
								here={key === here}
								last={part === shown[shown.length - 1]}
								onOpen={(): void => onOpen(part)}
								opening={opening === key}
								planning={busy === key}
								onPlan={(): void => void plan(part)}
								onStop={(): void => keys.onStop(index)}
							/>
						);
					})}
				</ol>
			)}
			{cut && !ordering && (
				<button type="button" onClick={(): void => setWhole(true)} className={cn(TOOL, "mt-6")}>
					{t("series.story.whole", { count: shown.length })}
				</button>
			)}
			{canPart && item && <ApartChoice item={item} edits={edits} />}
			{apart.length > 0 && (
				<div className="mt-9">
					<h3 id="series-story-apart" className="font-heading text-[17px] font-semibold">
						{t("series.story.apart")}
					</h3>
					<ul ref={apartKeys.ref} aria-labelledby="series-story-apart" onKeyDown={apartKeys.onKeyDown} className={TILES}>
						{apart.map((part, index) => (
							<SeriesTile
								key={seriesKey(part.series)}
								series={part.series}
								stop={index === apartKeys.stop}
								busy={opening === seriesKey(part.series)}
								onStop={(): void => apartKeys.onStop(index)}
								onOpen={(): void => void open(part.series, mode)}
								line={[t("series.relation", { relation: part.relation }), part.series.year].filter(Boolean).join(" · ")}
							/>
						))}
					</ul>
				</div>
			)}
		</section>
	);
}
