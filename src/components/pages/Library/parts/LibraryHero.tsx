import { CheckCircleIcon, MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { InkAccent, InkTextWash } from "@/components/ui/cards/ink/index.tsx";
import { nextText, placeText, unitName, watchText } from "../utils/words.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { findPath, pickUp, shelfPath, shelfProgress } from "../utils/shelf.ts";
import useSkyStage from "@/components/ui/dither/useSkyStage.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import InkCard from "@/components/ui/cards/ink/InkCard.tsx";
import PondSky from "@/components/ui/dither/PondSky.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "../utils/pointed.ts";
import { targetOfItem } from "../utils/play.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfProgress from "./ShelfProgress.tsx";
import ShelfPicture from "./ShelfPicture.tsx";
import ShelfRibbon from "./ShelfRibbon.tsx";
import HeartButton from "./HeartButton.tsx";
import EditButton from "./EditButton.tsx";
import { Link } from "react-router";

import type { InkSky } from "@/components/ui/cards/ink/utils/types.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

type LibraryHeroProps = {
	mode: Mode;
	/** The whole library of the mode, whatever is filtered. Never empty. */
	items: ReadonlyArray<LibraryItem>;
	edits: LibraryEdits;
	/** Its picture is the card under the pointer or the focus (`library.hoverCard`). */
	follows: boolean;
};

/** From here on a series is "nearly done". */
const NEARLY = 0.85;
/** The koi's water: from a little over the surface, so a back can break it, down to the card's foot. */
const KOI_OVER = 20;
const PAD = "px-6 max-md:px-4";
const FILLED = cn(
	FOCUS_RING,
	"inline-flex h-10 min-w-0 items-center gap-2 rounded-full bg-primary px-4.5 text-[14px] font-semibold text-primary-foreground tabular-nums transition-colors hover:bg-primary/90",
);

/** The picture of the hero: the series you left off at, or the one you point at, with the button that goes on. */
function LeftOff({ item, pointed, edits }: { item: LibraryItem; pointed: boolean; edits: LibraryEdits }): ReactNode {
	// Hooks
	const words = useIntl();
	const play = usePlay();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const { t } = words;
	const { seriesId, title, next, favorite } = item;
	const target = targetOfItem(item);
	const slide = reduce ? 0 : 8;

	return (
		<section
			data-sky-aside
			data-library-left={seriesId}
			aria-label={t("library.hero.label")}
			className="group/left relative isolate h-57 min-w-0 overflow-hidden rounded-[20px] bg-black text-white shadow-[0_18px_40px_-24px_rgb(0_0_0/0.8)] @min-[56rem]:col-start-3"
		>
			<AnimatePresence initial={false}>
				<m.div
					key={seriesId}
					exit={{ opacity: 0 }}
					className="absolute inset-0 -z-20"
					animate={{ opacity: 1, scale: 1 }}
					initial={{ opacity: 0, scale: reduce ? 1 : 1.04 }}
					transition={{ duration: reduce ? 0 : 0.45, ease: MOTION_EASE_OUT }}
				>
					<ShelfPicture wide item={item} className="size-full bg-black!" />
				</m.div>
			</AnimatePresence>
			<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-black/92 via-black/60 to-black/10" />
			<AnimatePresence mode="wait" initial={false}>
				<m.div
					key={seriesId}
					animate={{ opacity: 1, y: 0 }}
					initial={{ opacity: 0, y: slide }}
					className="flex h-full flex-col justify-end p-5"
					transition={{ duration: reduce ? 0 : 0.22, ease: MOTION_EASE_OUT }}
					exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.08 } }}
				>
					<p className="text-[13px] font-medium text-white/85">{t(pointed ? "library.hero.pointing" : "library.hero.pickUp")}</p>
					<h3 title={title} className="mt-0.5 line-clamp-2 pb-0.5 font-heading text-[25px] leading-tight font-bold">
						<Link to={shelfPath(item)} className={cn(FOCUS_RING, "after:absolute after:inset-0 after:rounded-[20px]")}>
							{title}
						</Link>
					</h3>
					<p className="truncate text-[13.5px] text-white/90 tabular-nums">{`${nextText(item, words)} · ${placeText(item, t)}`}</p>
					<ShelfProgress item={item} className="mt-2.5 h-1 rounded-full bg-white/30" />
					<div className="relative z-10 mt-3.5 flex items-center gap-2 self-start">
						{target && next ? (
							<button type="button" onClick={(): void => play(target)} className={FILLED}>
								<PlayIcon aria-hidden weight="fill" className="size-4 shrink-0" />
								<span className="truncate">{watchText(next, t)}</span>
							</button>
						) : next && next.fileId === null ? (
							<Link to={findPath(item)} className={FILLED}>
								<MagnifyingGlassIcon aria-hidden weight="bold" className="size-4 shrink-0" />
								<span className="truncate">{t("library.hero.find", { unit: unitName(next, t) })}</span>
							</Link>
						) : (
							next && (
								<span className="inline-flex h-10 items-center gap-2 rounded-full bg-black/65 px-4 text-[14px] font-semibold">
									<CheckCircleIcon aria-hidden weight="fill" className="size-4.5" />
									{t("library.hero.here", { unit: unitName(next, t) })}
								</span>
							)
						)}
						<HeartButton onArt title={title} on={favorite !== null} onChange={(on): void => edits.setFavorite(item, on)} className="size-10" />
						<EditButton onArt title={title} onClick={(): void => edits.open(seriesId)} className="size-10" />
					</div>
				</m.div>
			</AnimatePresence>
		</section>
	);
}

/**
 * The hero of the Library (D-79): how the shelf stands, in a sentence; beside it the series you left off at, which gives its place to the one
 * you point at; and in the water every series by how far along it is.
 *
 * Why it does not tell screen readers which card is pointed at: the card with the focus was just read out, and this repeats it.
 *
 * @example
 * ```tsx
 * <LibraryHero mode="anime" items={items} edits={edits} follows />
 * ```
 */
export default function LibraryHero({ mode, items, edits, follows }: LibraryHeroProps): ReactNode {
	// Hooks
	const { t } = useIntl();
	const { anchorRef, stage } = useSkyStage();
	const pointed = usePointed((state) => state.pointed);

	// Constants
	const found = follows && pointed !== null ? items.find((item) => item.seriesId === pointed) : undefined;
	const left = found ?? pickUp(items);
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
				<div className={`${PAD} grid items-start gap-x-8 gap-y-6 @min-[56rem]:grid-cols-[minmax(0,30rem)_minmax(3rem,1fr)_minmax(0,29rem)]`}>
					<div ref={anchorRef} className="min-w-0">
						<InkHeroCopy
							titleAs="h2"
							descriptionOnMobile={false}
							title={
								<>
									{t("library.hero.shelf", { count: items.length })} <InkAccent>{t("library.hero.open", { count: open.length })}</InkAccent>
									{nearly > 0 ? `, ${t("library.hero.nearly", { count: nearly })}` : "."}
								</>
							}
						>
							{[closest && t("library.hero.closest", { name: closest.title }), unopened > 0 && t("library.hero.unopened", { count: unopened })]
								.filter(Boolean)
								.join(" ") || t("library.hero.quiet", { mode })}
						</InkHeroCopy>
					</div>
					{left && <LeftOff item={left} edits={edits} pointed={found !== undefined} />}
				</div>
				<div data-sky-water className={`${PAD} mt-6 pt-6 pb-5`}>
					<ShelfRibbon items={items} />
				</div>
			</div>
		</InkCard>
	);
}
