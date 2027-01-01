import { READY, isJust, justThis, standFilter, standGroups, standOf, STANDS } from "../../utils/stand.ts";
import { NO_FILTER, filterText, readFilter, type ShelfFilter } from "../../utils/filter.ts";
import { spaceColumns, standColumns, weekColumns } from "../../utils/heroColumns.ts";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import Fold from "@/components/pages/Search/parts/Fold.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { CaretDownIcon } from "@phosphor-icons/react";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import TideChart, { type TideColumn } from "./TideChart.tsx";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { arrivalsOf, weekOf } from "../../utils/week.ts";
import { goalsOf } from "../../utils/finish.ts";
import { usePointed } from "../../utils/pointed.ts";
import { useMemo, useState, type ReactNode } from "react";
import { sizeOf } from "../../utils/space.ts";
import CarePill from "../care/CarePill.tsx";
import HeroOverview from "./HeroOverview.tsx";
import QueuePill from "./QueuePill.tsx";
import SharingPill from "./SharingPill.tsx";
import HeroSpace from "./HeroSpace.tsx";
import HeroWeek from "./HeroWeek.tsx";
import HeroNow from "./HeroNow.tsx";

import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type LibraryHeroProps = {
	mode: Mode;
	/** The whole library of the mode, whatever is filtered. Never empty. */
	items: ReadonlyArray<LibraryItem>;
	edits: LibraryEdits;
	/** It shows the card under the pointer or the focus (`library.hoverCard`). */
	follows: boolean;
	/** Only its first line shows (`library.heroFolded`). */
	folded: boolean;
	onFold: (folded: boolean) => void;
	/** Opens what needs a look, by its key in the address. */
	onCare: (page: string) => void;
	/** Opens *What you share*. */
	onShared: () => void;
	/** Opens *Duplicates*. */
	onDuplicates: () => void;
	/** Opens *Free up space*. */
	onSpace: () => void;
};

/** What the water shows. */
type HeroView = "progress" | "space" | "week";

/** The koi's water starts a little over the surface, so a back can break it. */
const KOI_OVER = 20;

/** Only what there is something to show of. */
function viewsOf(bytes: number, dated: number): ReadonlyArray<HeroView> {
	return ["progress", ...(bytes > 0 ? (["space"] as const) : []), ...(dated > 0 ? (["week"] as const) : [])];
}

/** The caret that leaves only the first line. */
function HeroFold({ folded, onFold }: Pick<LibraryHeroProps, "folded" | "onFold">): ReactNode {
	// Hooks
	const t = useT();

	return (
		<button
			type="button"
			data-hero-fold
			aria-expanded={!folded}
			title={t(folded ? "library.hero.unfold" : "library.hero.fold")}
			aria-label={t("library.hero.label")}
			onClick={(): void => onFold(!folded)}
			className={cn(
				FOCUS_RING,
				"absolute top-5 right-6 grid size-8 place-items-center rounded-full border border-border/70 bg-card/85 transition-colors hover:border-foreground/30 max-md:right-4",
			)}
		>
			<CaretDownIcon
				aria-hidden
				weight="bold"
				className={cn("size-3.5 transition-transform duration-300 motion-reduce:transition-none", !folded && "rotate-180")}
			/>
		</button>
	);
}

/**
 * The hero of the Library (D-84, D-85): what is in it, in words on the left and as one dithered water on the right. The switch goes from where the
 * series stand to the room they take and to what comes out this week (`?hero=`). Pointing at a card of the shelf shows that series in place of
 * the words.
 *
 * Why not the series you left off at, large: that is Home's. Here it is one small button.
 *
 * Trap: one height whatever it holds, so the shelf under it does not move while you point along it. Only the caret folds it to its first line.
 * What measures the sky is in that line, since the rest is gone while it is folded.
 *
 * @example
 * ```tsx
 * <LibraryHero mode="anime" items={items} edits={edits} follows folded={false} onFold={fold} onCare={openPage} onShared={openShared} onDuplicates={openDuplicates} onSpace={openSpace} />
 * ```
 */
export default function LibraryHero(props: LibraryHeroProps): ReactNode {
	// Props
	const { mode, items, edits, follows, folded, onFold, onCare, onShared, onDuplicates, onSpace } = props;

	// State
	const [day, setDay] = useState<string | null>(null);

	// Hooks
	const words = useIntl();
	const [params, patchParams] = useUrlParams();
	const { anchorRef, stage } = useSkyStage();
	const { pointed, held, point } = usePointed();

	// Memoized Constants
	const groups = useMemo(() => standGroups(items), [items]);
	const arrivals = useMemo(() => arrivalsOf(items), [items]);
	const goals = useMemo(() => goalsOf(items), [items]);
	const week = useMemo(() => weekOf(arrivals, goals), [arrivals, goals]);

	// Constants
	const { t } = words;
	const bytes = sizeOf(items);
	const views = viewsOf(bytes, arrivals.length + goals.length);
	const view = views.find((one) => one === params.get("hero")) ?? "progress";
	const shown = pointed !== null && (follows || held) ? items.find(({ seriesId }) => seriesId === pointed) : undefined;
	const filtered = filterText(readFilter(params), params.get("tab"));
	const anyCold = groups.some(({ stand, items: cold }) => stand === "cold" && cold.length > 0);
	const picked = STANDS.find((stand) => isJust(filtered, standFilter(stand, anyCold))) ?? null;
	const largest = params.get("sort") === "size";
	const sharing = new Set(items.flatMap(({ shares }) => shares.map(({ torrentId }) => torrentId))).size;
	const columns = columnsOf(view);
	const under = shown && columns.find((column) => (view === "progress" ? column.key === standOf(shown) : column.items.includes(shown)));

	// Functions
	/** Leaves only these on the shelf. The same press again takes the filter away. */
	function toggle(filter: ShelfFilter): void {
		patchParams(justThis(isJust(filtered, filter) ? NO_FILTER : filter), { push: true });
	}

	function sortBySize(on: boolean): void {
		patchParams({ sort: on ? "size" : null }, { push: true });
	}

	function setView(next: HeroView): void {
		point(null);
		setDay(null);
		patchParams({ hero: next === "progress" ? null : next });
	}

	function columnsOf(one: HeroView): ReadonlyArray<TideColumn> {
		if (one === "progress") return standColumns(groups, picked, (stand) => toggle(standFilter(stand, anyCold)), t);
		if (one === "week") {
			return weekColumns(
				week,
				day,
				(next) => {
					point(null);
					setDay(next);
				},
				mode,
				words,
			);
		}
		return spaceColumns(
			items,
			held ? pointed : null,
			(seriesId) => point(seriesId, true),
			() => sortBySize(true),
			t,
		);
	}

	function renderWords(): ReactNode {
		if (shown) return <HeroNow item={shown} edits={edits} space={view === "space"} onClose={(): void => point(null)} />;
		if (view === "week") return <HeroWeek mode={mode} arrivals={arrivals} goals={goals} week={week} day={week.find(({ key }) => key === day) ?? null} />;
		if (view === "space")
			return <HeroSpace mode={mode} items={items} bySize={largest} onSpace={onSpace} onDuplicates={onDuplicates} onBySize={(): void => sortBySize(!largest)} />;
		return <HeroOverview mode={mode} items={items} filtered={filtered} onReady={(): void => toggle(READY)} />;
	}

	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	return (
		<InkCard
			glyph="書"
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			renderSky={renderSky}
			cardClassName="@container rounded-3xl p-0"
			pond={stage === null ? undefined : { top: stage.horizon - KOI_OVER, height: stage.height - stage.horizon + KOI_OVER, surface: KOI_OVER }}
		>
			<InkTextWash />
			<div data-library-hero={view} className="relative px-6 pt-5 pb-6 max-md:px-4">
				<div className="flex min-h-8 flex-wrap items-center gap-x-2.5 gap-y-1.5 pr-10.5">
					<p className={cn(SMALL_TEXT_WASH, "mr-auto text-[14px] text-muted-foreground tabular-nums")}>
						<b className="mr-2.5 text-[15px] font-semibold text-foreground">{t("library.hero.label")}</b>
						{t("library.hero.series", { count: items.length })}
						{bytes > 0 && ` · ${t("library.hero.size", { size: formatSizeBytes(bytes) })}`}
					</p>
					{mode === "anime" && <QueuePill onOpen={(): void => patchParams({ queue: "1" })} />}
					<SharingPill count={sharing} onOpen={onShared} />
					<CarePill mode={mode} items={items} onOpen={onCare} />
					{views.length > 1 && !folded && (
						<Segmented
							size="xs"
							value={view}
							onValueChange={setView}
							aria-label={t("library.hero.view")}
							options={views.map((value) => ({ value, label: t(`library.hero.view.${value}`) }))}
						/>
					)}
					<HeroFold folded={folded} onFold={onFold} />
				</div>
				<div ref={anchorRef} aria-hidden className="h-0 max-w-[24.5rem] @max-[50rem]:max-w-96" />
				<Fold open={!folded}>
					<div className="mt-3 flex gap-8 @max-[50rem]:flex-col @max-[50rem]:gap-3">
						<div className="relative z-20 flex h-68 w-full max-w-[24.5rem] min-w-0 shrink-0 items-center @max-[50rem]:h-62 @max-[50rem]:max-w-96">
							<div className="w-full min-w-0">{renderWords()}</div>
						</div>
						<div className="h-68 min-w-0 flex-1 @max-[50rem]:h-60 @max-[50rem]:flex-none">
							<TideChart label={t(`library.hero.water.${view}`)} columns={columns} pointed={shown && under ? { item: shown, key: under.key } : null} />
						</div>
					</div>
				</Fold>
			</div>
		</InkCard>
	);
}
