import { pickUp, standing, waitingMinutes } from "../../utils/shelf.ts";
import { InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "../../utils/pointed.ts";
import { cn } from "@/utils/functions/helpers.ts";
import UnsortedPill from "./UnsortedPill.tsx";
import HeroCovers from "./HeroCovers.tsx";
import HeroNow from "./HeroNow.tsx";
import { useState, type ReactNode } from "react";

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
 * The hero of the Library (D-82): one series on the pond, the one you left off at, with the others you are on standing beside it. Pressing one
 * of those, or pointing at a card of the shelf, brings it forward.
 *
 * Trap: one height whatever it holds, so the shelf under it does not move while you point along it.
 *
 * @example
 * ```tsx
 * <LibraryHero mode="anime" items={items} edits={edits} follows onSort={openUnsorted} />
 * ```
 */
export default function LibraryHero({ mode, items, edits, follows, onSort }: LibraryHeroProps): ReactNode {
	// State
	const [chosen, setChosen] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const { anchorRef, stage } = useSkyStage();
	const { pointed, point } = usePointed();

	// Constants
	const by = (seriesId: number | null): LibraryItem | undefined => (seriesId === null ? undefined : items.find((item) => item.seriesId === seriesId));
	const found = follows ? by(pointed) : undefined;
	const shown = found ?? by(chosen) ?? pickUp(items);
	const open = items.filter((item) => item.status === "current" || item.status === "repeating").length;
	const waiting = items.reduce((sum, item) => sum + item.waiting, 0);
	const hours = Math.round(waitingMinutes(items) / 60);
	const facts = [
		t("library.hero.series", { count: items.length }),
		t("library.hero.open", { count: open }),
		t("library.hero.waiting", { mode, count: waiting }),
	];

	// Functions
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
						<b className="mr-2.5 text-[15px] font-semibold text-foreground">{t("library.hero.shelf")}</b>
						{facts.join(" · ")}
						{hours > 0 && <span className="@max-[42rem]:hidden">{` · ${t("library.hero.hours", { count: hours })}`}</span>}
					</p>
					<UnsortedPill mode={mode} onSort={onSort} />
				</div>
				{shown && (
					<div className="mt-3 flex h-68 items-center justify-between gap-8 max-md:h-60">
						<div ref={anchorRef} className="w-full max-w-lg min-w-0 @max-[42rem]:max-w-md">
							<HeroNow item={shown} edits={edits} pointed={found !== undefined} />
						</div>
						<HeroCovers
							shown={shown}
							others={standing(items, shown.seriesId)}
							onPick={(seriesId): void => {
								setChosen(seriesId);
								point(null);
							}}
						/>
					</div>
				)}
			</div>
		</InkCard>
	);
}
