import { ArrowClockwiseIcon, ArrowRightIcon, CompassIcon, ListNumbersIcon, PlayIcon } from "@phosphor-icons/react";
import useLibraryEdits from "@/components/pages/Library/utils/useLibraryEdits.ts";
import { moved, planHours, PLAN_SORTS, type PlanSort } from "../utils/plan.ts";
import { targetOfItem } from "@/components/pages/Library/utils/play.ts";
import { findPath } from "@/components/pages/Library/utils/shelf.ts";
import BinDialog from "@/components/pages/Library/parts/BinDialog.tsx";
import DitherFrame from "@/components/ui/dither/DitherFrame.tsx";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import usePlay from "@/components/session/utils/usePlay.ts";
import { RadioGroup } from "@base-ui/react/radio-group";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { SEARCH_FACES } from "../utils/emptyFaces.ts";
import { OwnOrder, WorkedOut } from "./PlanList.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { Link, useNavigate } from "react-router";
import { useState, type ReactNode } from "react";
import { Radio } from "@base-ui/react/radio";
import usePlan from "../utils/usePlan.ts";
import CardAction from "./CardAction.tsx";
import SideCard from "./SideCard.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { PlanActions } from "./PlanRow.tsx";
import type { Mode } from "@/types/common.ts";

type PlanToWatchProps = {
	mode: Mode;
	/** Results are on the page: only the first few show. */
	compact?: boolean;
	/** Searches the releases of a series here. */
	onFind: (title: string) => void;
	/** Takes the reader to *Wander by genre*. Leave out where it is not on the page (while results show, outside the app). */
	onBrowse?: () => void;
};

/** The rest is one click away, in the Library. Beside results, a longer list would not fit under how the sources answer. */
const SHOWN = { page: 12, results: 4 } as const;

const SMALL_BUTTON = cn(FOCUS_RING, "inline-flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-semibold transition-colors");

/** *My order · Priority · Shortest · Newest*. It wraps: beside the results there is no room for all four in every language. */
function PlanSorts({ value, onChange }: { value: PlanSort; onChange: (sort: PlanSort) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<RadioGroup
			value={value}
			aria-label={t("search.plan.sort")}
			onValueChange={(next): void => onChange(next as PlanSort)}
			className="flex flex-wrap gap-1.5 pt-3 pb-2"
		>
			{PLAN_SORTS.map((sort) => (
				<Radio.Root
					key={sort}
					value={sort}
					nativeButton
					render={<button type="button" />}
					className={cn(
						FOCUS_RING,
						"h-7 cursor-pointer rounded-full px-3 text-[12px] font-medium ring-1 transition-colors ring-inset",
						sort === value ? "bg-foreground text-background ring-foreground" : "text-muted-foreground ring-border hover:text-foreground",
					)}
				>
					{t(`search.plan.sort.${sort}`)}
				</Radio.Root>
			))}
		</RadioGroup>
	);
}

/**
 * Plan to Watch / Read on Search (F67): the library's planned series in the user's order, with a star for what comes first, what finds its
 * releases, and *Start the next one*. The same list as on Home and in the Library.
 *
 * The card's border is dithered ink (`DitherFrame`). While the list loads, ink runs round it, *Refresh* beside the title turns, and
 * numbered places in dithered ink (`DitherCard`) stand where the series will. Empty, it shows a face, what goes here and a way to find
 * something, centred: *Browse by genre*, when that section is on the page.
 * The card folds only once it holds series (`collapsible`): an empty one has nothing to put away.
 *
 * @example
 * ```tsx
 * <PlanToWatch mode="anime" onFind={search} onBrowse={showGenres} />
 * ```
 */
export default function PlanToWatch({ mode, compact = false, onFind, onBrowse }: PlanToWatchProps): ReactNode {
	// State
	const [sort, setSort] = useState<PlanSort>("mine");
	/** A new face in the empty state after each *Refresh*. */
	const [redraw, setRedraw] = useState<number>(0);

	// Hooks
	const t = useT();
	const { intl } = useIntl();
	const play = usePlay();
	const navigate = useNavigate();
	const { items, failed, busy, refresh, star, reorder } = usePlan(mode, sort);
	const { edits, binning, closeBin, bin } = useLibraryEdits(mode);

	// Constants
	const verb = mode === "anime" ? "watch" : "read";
	const title = t(`search.plan.title.${verb}`);
	const most = compact ? SHOWN.results : SHOWN.page;
	const shown = items?.slice(0, most) ?? [];
	const total = items?.length ?? 0;
	const hours = planHours(items ?? []);
	const next = shown[0];
	const actions: PlanActions = {
		star,
		remove: edits.remove,
		find: (item): void => onFind(item.titleRomaji || item.title),
		move: sort === "mine" ? move : undefined,
	};

	// Functions
	function move(item: LibraryItem, by: -1 | 1): void {
		const ids = (items ?? []).map((one) => one.seriesId);
		const from = ids.indexOf(item.seriesId);
		const to = from + by;
		if (from >= 0 && to >= 0 && to < ids.length) reorder(moved(ids, from, to));
	}

	/** Only the first ones are on the page, so the rest keeps its order after them. */
	function dropped(seriesIds: ReadonlyArray<number>): void {
		reorder([...seriesIds, ...(items ?? []).slice(most).map((item) => item.seriesId)]);
	}

	function startNext(item: LibraryItem): void {
		const target = targetOfItem(item);
		if (target) play(target);
		else void navigate(findPath(item));
	}

	function again(): void {
		refresh();
		setRedraw((count) => count + 1);
	}

	return (
		<SideCard
			id={`plan-${mode}`}
			title={title}
			icon={ListNumbersIcon}
			mark="予定"
			collapsible={total > 0}
			frame={<DitherFrame running={items === null} radius={22} />}
			action={<CardAction icon={ArrowClockwiseIcon} label={t(busy ? "search.plan.refreshing" : "search.plan.refresh")} busy={busy} onClick={again} />}
		>
			{items === null ? (
				<div role="status" aria-label={t(`search.plan.loading.${verb}`)} className="grid grid-cols-4 gap-2.5 pt-4">
					{[0, 1, 2, 3].map((place) => (
						<DitherCard key={place} index={place} label={intl.formatNumber(place + 1)} className="rounded-[10px]" />
					))}
				</div>
			) : next === undefined ? (
				<KaomojiEmpty
					compact
					key={`${mode}-${redraw}`}
					faces={SEARCH_FACES.plan}
					kind={`search-plan-${mode}`}
					line={t(failed ? "search.plan.unread" : "search.plan.empty")}
					hint={t(failed ? "search.plan.unreadHint" : `search.plan.emptyHint.${verb}`)}
					action={
						onBrowse &&
						!failed && (
							<button
								type="button"
								onClick={onBrowse}
								className="inline-flex h-8 items-center gap-2 rounded-full border border-border/80 bg-background/60 px-3.5 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
							>
								<CompassIcon aria-hidden weight="bold" className="size-3.5" />
								{t("search.plan.browse")}
							</button>
						)
					}
				/>
			) : (
				<>
					<p className="pt-1 text-[13px] text-muted-foreground tabular-nums">
						{[t("search.plan.count", { count: total }), hours > 0 && t("search.plan.hours", { mode, hours })].filter(Boolean).join(" · ")}
					</p>
					{total > 1 && <PlanSorts value={sort} onChange={setSort} />}
					{sort === "mine" ? (
						<OwnOrder items={shown} total={total} label={title} actions={actions} onReorder={dropped} />
					) : (
						<WorkedOut items={shown} label={title} actions={actions} />
					)}
					<div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3.5">
						<button
							type="button"
							title={next.title}
							onClick={(): void => startNext(next)}
							className={cn(SMALL_BUTTON, "bg-primary text-primary-foreground hover:bg-primary/90")}
						>
							<PlayIcon aria-hidden weight="fill" className="size-3.5" />
							{t("search.plan.start", { mode })}
						</button>
						<Link to="/Library?tab=planning" className={cn(SMALL_BUTTON, "text-foreground hover:bg-foreground/8")}>
							{total > most ? t("search.plan.all", { count: total }) : t("search.plan.library")}
							<ArrowRightIcon aria-hidden weight="bold" className="size-3" />
						</Link>
					</div>
				</>
			)}
			<BinDialog item={binning} onClose={closeBin} onBin={(item): void => void bin(item)} />
		</SideCard>
	);
}
