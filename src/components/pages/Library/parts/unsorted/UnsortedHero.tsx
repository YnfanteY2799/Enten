import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import { bytesOf, filesOf, guessColumns, guessOf, type Guess, type UnsortedGroup } from "../../utils/unsorted.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { InkAccent, InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import TideChart from "../hero/TideChart.tsx";
import { MAIN_PILL } from "../hero/classes.ts";

import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { ReactNode } from "react";

type UnsortedHeroProps = {
	/** Every name of the mode, whatever is filtered. Never empty. */
	groups: ReadonlyArray<UnsortedGroup>;
	/** The part of them the list shows. */
	shown: Guess | null;
	onShow: (guess: Guess) => void;
	/** Shows the likely ones, ticked, to be looked over before they are taken. */
	onCheck: () => void;
};

/** The koi's water starts a little over the surface, so a back can break it. */
const KOI_OVER = 20;

/**
 * The hero of *Unsorted*: how much waits for a series, and as one dithered water how sure Enten is of what it suggests. A press on a part leaves only
 * those in the list.
 *
 * @example
 * ```tsx
 * <UnsortedHero groups={groups} shown={null} onShow={show} onCheck={checkLikely} />
 * ```
 */
export default function UnsortedHero({ groups, shown, onShow, onCheck }: UnsortedHeroProps): ReactNode {
	// Hooks
	const t = useT();
	const { anchorRef, stage } = useSkyStage();

	// Constants
	const files = filesOf(groups);
	const likely = groups.filter((group) => guessOf(group) === "likely").length;

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	return (
		<InkCard
			glyph="整"
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			renderSky={renderSky}
			cardClassName="@container rounded-3xl p-0"
			pond={stage === null ? undefined : { top: stage.horizon - KOI_OVER, height: stage.height - stage.horizon + KOI_OVER, surface: KOI_OVER }}
		>
			<InkTextWash />
			<div data-unsorted-hero className="relative px-6 pt-5 pb-6 max-md:px-4">
				<p className={cn(SMALL_TEXT_WASH, "flex min-h-8 items-center text-[14px] text-muted-foreground tabular-nums")}>
					<b className="mr-2.5 text-[15px] font-semibold text-foreground">{t("library.unsorted.hero.label")}</b>
					{formatSizeBytes(bytesOf(groups))}
				</p>
				<div ref={anchorRef} aria-hidden className="h-0 max-w-[24.5rem] @max-[50rem]:max-w-96" />
				<div className="mt-3 flex gap-8 @max-[50rem]:flex-col @max-[50rem]:gap-3">
					<div className="relative z-20 flex h-68 w-full max-w-[24.5rem] min-w-0 shrink-0 items-center @max-[50rem]:h-auto @max-[50rem]:max-w-96">
						<section aria-label={t("library.unsorted.hero.label")} className="w-full min-w-0">
							<InkHeroCopy
								titleAs="h2"
								descriptionOnMobile
								title={
									<>
										<span className="block">{t("library.unsorted.hero.files", { count: files })}</span>
										<InkAccent>{t("library.unsorted.hero.names", { count: groups.length })}</InkAccent>
									</>
								}
							>
								{t("library.unsorted.body")}
							</InkHeroCopy>
							{likely > 0 && (
								<button type="button" data-check-likely onClick={onCheck} className={cn(MAIN_PILL, "mt-5")}>
									{t("library.unsorted.hero.check", { count: likely })}
								</button>
							)}
						</section>
					</div>
					<div className="h-68 min-w-0 flex-1 @max-[50rem]:h-60 @max-[50rem]:flex-none">
						<TideChart label={t("library.unsorted.hero.water")} columns={guessColumns(groups, shown, onShow, t)} />
					</div>
				</div>
			</div>
		</InkCard>
	);
}
