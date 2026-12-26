import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { InkAccent, InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import { pickUp, findPath, shelfProgress } from "../utils/shelf.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import { nextText, placeText, watchText } from "../utils/words.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import { targetOfItem } from "../utils/play.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfProgress from "./ShelfProgress.tsx";
import ShelfPicture from "./ShelfPicture.tsx";
import ShelfRibbon from "./ShelfRibbon.tsx";
import { PlayIcon } from "@phosphor-icons/react";
import { Link } from "react-router";

import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ShelfTab } from "../utils/shelf.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

/** From here on a series is "nearly done". */
const NEARLY = 0.85;
/** The koi's water: from a little over the surface, so a back can break it, down to the card's foot. */
const KOI_OVER = 20;
const PAD = "px-6 max-md:px-4";

/**
 * The hero of *Original*: how the shelf stands, in a sentence; where you left off; and in the water every series by how far along it is.
 *
 * @example
 * ```tsx
 * <OriginalHero mode="anime" items={items} counts={counts} />
 * ```
 */
export default function OriginalHero({ mode, items, counts }: { mode: Mode; items: ReadonlyArray<LibraryItem>; counts: Record<ShelfTab, number> }): ReactNode {
	// Hooks
	const words = useIntl();
	const { anchorRef, stage } = useSkyStage();
	const play = usePlay();

	// Constants
	const { t } = words;
	const left = pickUp(items);
	const target = left ? targetOfItem(left) : null;
	const open = items.filter((item) => item.status === "current" || item.status === "repeating");
	const nearing = open.filter((item) => item.done > 0 && (shelfProgress(item) ?? 0) < 1).sort((a, b) => (shelfProgress(b) ?? 0) - (shelfProgress(a) ?? 0));
	const nearly = nearing.filter((item) => (shelfProgress(item) ?? 0) >= NEARLY).length;
	const closest = nearing[0];
	const unopened = items.filter((item) => item.done === 0 && item.status !== "completed").length;

	// Functions
	function renderSky({ sky, dark }: { sky: InkSky; dark: boolean }): ReactNode {
		return stage === null ? null : <PondSky sky={sky} dark={dark} stage={stage} />;
	}

	return (
		<InkCard
			glyph="棚"
			scene="calm"
			koiCount={2}
			koiPalette="auto"
			renderSky={renderSky}
			pond={stage === null ? undefined : { top: stage.horizon - KOI_OVER, height: stage.height - stage.horizon + KOI_OVER, surface: KOI_OVER }}
			className="mb-0"
			cardClassName="@container rounded-3xl p-0"
		>
			<InkTextWash />
			<div className="relative pt-5">
				<div className={PAD}>
					<p className={cn(SMALL_TEXT_WASH, "text-[15px] font-semibold text-foreground")}>{t("library.original.label")}</p>
				</div>
				<div className={`${PAD} grid items-start gap-x-8 gap-y-6 pt-4 @min-[56rem]:grid-cols-[minmax(0,30rem)_minmax(3rem,1fr)_minmax(0,29rem)]`}>
					<div ref={anchorRef} className="min-w-0">
						<InkHeroCopy
							titleAs="h2"
							descriptionOnMobile={false}
							title={
								<>
									{t("library.original.shelf", { count: items.length })} <InkAccent>{t("library.original.open", { count: counts.current })}</InkAccent>
									{nearly > 0 ? `, ${t("library.original.nearly", { count: nearly })}` : "."}
								</>
							}
						>
							{[closest && t("library.original.closest", { name: closest.title }), unopened > 0 && t("library.original.unopened", { count: unopened })]
								.filter(Boolean)
								.join(" ") || t("library.original.quiet", { mode })}
						</InkHeroCopy>
					</div>
					{left && (
						<div className="relative min-w-0 @min-[56rem]:col-start-3">
							<Link
								to={findPath(left)}
								data-sky-aside
								className={cn(
									FOCUS_RING,
									"group/left relative isolate flex h-52 min-w-0 flex-col justify-end overflow-hidden rounded-[20px] bg-black p-5 text-white shadow-[0_18px_40px_-24px_rgb(0_0_0/0.8)]",
								)}
							>
								<ShelfPicture
									wide
									item={left}
									className="absolute! inset-0 -z-20 size-full bg-black! transition-transform duration-500 ease-out group-hover/left:scale-[1.03] motion-reduce:transform-none"
								/>
								<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/55 to-black/10" />
								<span className="text-[11.5px] font-semibold tracking-[0.16em] text-white/90 uppercase">{t("library.original.left")}</span>
								<span className="mt-1 line-clamp-2 pb-0.5 font-heading text-[25px] leading-tight font-bold">{left.title}</span>
								<span className="mt-0.5 truncate text-[13.5px] text-white/90 tabular-nums">{`${nextText(left, words)} · ${placeText(left, t)}`}</span>
								<ShelfProgress item={left} className="mt-3 h-1 rounded-full bg-white/30" />
							</Link>
							{target && left.next && (
								<button
									type="button"
									onClick={(): void => play(target)}
									className={cn(
										FOCUS_RING,
										"absolute top-4 right-4 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4.5 text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90",
									)}
								>
									<PlayIcon aria-hidden weight="fill" className="size-4" />
									{watchText(left.next, t)}
								</button>
							)}
						</div>
					)}
				</div>
				<div data-sky-water className={`${PAD} mt-6 pt-6 pb-5`}>
					<ShelfRibbon items={items} />
				</div>
			</div>
		</InkCard>
	);
}
