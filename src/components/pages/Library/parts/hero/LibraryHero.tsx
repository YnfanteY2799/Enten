import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import { READY, isJust, justThis, standFilter, standGroups, standOf, STANDS } from "../../utils/stand.ts";
import { NO_FILTER, filterText, readFilter, type ShelfFilter } from "../../utils/filter.ts";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "../../utils/pointed.ts";
import { useMemo, type ReactNode } from "react";
import UnsortedPill from "./UnsortedPill.tsx";
import HeroOverview from "./HeroOverview.tsx";
import StandChart from "./StandChart.tsx";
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
	/** Opens *Unsorted*. */
	onSort: () => void;
};

/** The koi's water starts a little over the surface, so a back can break it. */
const KOI_OVER = 20;

/**
 * The hero of the Library (D-84): what is ready to watch or read here, and where every series stands, as one dithered water. *Show them* and each
 * part of the water filter the shelf under it. Pointing at a card of the shelf shows that series in place of the sentence.
 *
 * Why not the series you left off at, large: that is Home's. Here it is one small button.
 *
 * Trap: one height whatever it holds, so the shelf under it does not move while you point along it.
 *
 * @example
 * ```tsx
 * <LibraryHero mode="anime" items={items} edits={edits} follows onSort={openUnsorted} />
 * ```
 */
export default function LibraryHero({ mode, items, edits, follows, onSort }: LibraryHeroProps): ReactNode {
	// Hooks
	const t = useT();
	const [params, patchParams] = useUrlParams();
	const { anchorRef, stage } = useSkyStage();
	const pointed = usePointed((state) => state.pointed);

	// Memoized Constants
	const groups = useMemo(() => standGroups(items), [items]);

	// Constants
	const shown = follows && pointed !== null ? items.find(({ seriesId }) => seriesId === pointed) : undefined;
	const filtered = filterText(readFilter(params), params.get("tab"));
	const anyCold = groups.some(({ stand, items: cold }) => stand === "cold" && cold.length > 0);
	const picked = STANDS.find((stand) => isJust(filtered, standFilter(stand, anyCold))) ?? null;
	const bytes = items.reduce((sum, item) => sum + item.bytes, 0);

	// Functions
	/** Leaves only these on the shelf. The same press again takes the filter away. */
	function toggle(filter: ShelfFilter): void {
		patchParams(justThis(isJust(filtered, filter) ? NO_FILTER : filter), { push: true });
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
			<div data-library-hero className="relative px-6 pt-5 pb-6 max-md:px-4">
				<div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-1">
					<p className={cn(SMALL_TEXT_WASH, "text-[14px] text-muted-foreground tabular-nums")}>
						<b className="mr-2.5 text-[15px] font-semibold text-foreground">{t("library.hero.label")}</b>
						{t("library.hero.series", { count: items.length })}
						{bytes > 0 && ` · ${t("library.hero.size", { size: formatSizeBytes(bytes) })}`}
					</p>
					<UnsortedPill mode={mode} onSort={onSort} />
				</div>
				<div className="mt-3 flex gap-8 @max-[50rem]:flex-col @max-[50rem]:gap-3">
					<div ref={anchorRef} className="flex h-68 w-full max-w-[24.5rem] min-w-0 shrink-0 items-center @max-[50rem]:h-60 @max-[50rem]:max-w-96">
						<div className="w-full min-w-0">
							{shown ? (
								<HeroNow item={shown} edits={edits} />
							) : (
								<HeroOverview mode={mode} items={items} filtered={filtered} onReady={(): void => toggle(READY)} />
							)}
						</div>
					</div>
					<div className="h-68 min-w-0 flex-1 @max-[50rem]:h-60 @max-[50rem]:flex-none">
						<StandChart
							groups={groups}
							picked={picked}
							onPick={(stand): void => toggle(standFilter(stand, anyCold))}
							pointed={shown ? { item: shown, stand: standOf(shown) } : null}
						/>
					</div>
				</div>
			</div>
		</InkCard>
	);
}
