import { CheckCircleIcon, MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { countText, factsText, nextText, unitName, waitingText, watchText } from "../utils/words.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { pickUp, findPath } from "../utils/shelf.ts";
import usePlay from "@/components/session/utils/usePlay.ts";
import { targetOfItem } from "../utils/play.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { genreName } from "@/utils/i18n/genre.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { usePointed } from "../utils/pointed.ts";
import { cn } from "@/utils/functions/helpers.ts";
import HeartButton from "./HeartButton.tsx";
import ShelfPicture from "./ShelfPicture.tsx";
import { Link } from "react-router";

import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

const FILLED = cn(
	FOCUS_RING,
	"inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-[14.5px] font-semibold text-primary-foreground transition-colors hover:bg-primary/90",
);

type FlowHeroProps = {
	items: ReadonlyArray<LibraryItem>;
	edits: LibraryEdits;
	/** It shows the card under the pointer or the focus (`library.hoverCard`). */
	follows: boolean;
};

/**
 * The hero of the *New* design (F155): the series you left off at on its key art, and the one you point at while you look around.
 *
 * Why it does not say so to screen readers each time: the card with the focus was just read out, and this repeats it.
 *
 * @example
 * ```tsx
 * <FlowHero items={items} edits={edits} follows />
 * ```
 */
export default function FlowHero({ items, edits, follows }: FlowHeroProps): ReactNode {
	// Hooks
	const words = useIntl();
	const play = usePlay();
	const reduce = Boolean(useReducedMotion());
	const pointed = usePointed((state) => state.pointed);

	// Constants
	const { t } = words;
	const found = follows && pointed !== null ? items.find((one) => one.seriesId === pointed) : undefined;
	const item = found ?? pickUp(items);
	if (!item) return null;
	const { seriesId, title, titleNative, next, waiting, mode, genres, favorite } = item;
	const kinds = genres.slice(0, 3).map((genre) => genreName(genre, t));
	const facts = [kinds.join(", "), factsText(item, t), countText(item, t)].filter(Boolean).join(" · ");
	const target = targetOfItem(item);
	const slide = reduce ? 0 : 10;

	return (
		<section
			data-flow-hero
			aria-label={t("library.hero.label")}
			className="relative isolate h-56 overflow-hidden rounded-[24px] bg-black text-white shadow-[0_22px_44px_-32px_rgb(0_0_0/0.8)] ring-1 ring-foreground/10"
		>
			<AnimatePresence initial={false}>
				<m.div
					key={seriesId}
					exit={{ opacity: 0 }}
					className="absolute inset-0 -z-20"
					animate={{ opacity: 1, scale: 1 }}
					transition={{ duration: 0.5, ease: MOTION_EASE_OUT }}
					initial={{ opacity: 0, scale: reduce ? 1 : 1.04 }}
				>
					<ShelfPicture wide item={item} className="size-full bg-black!" />
				</m.div>
			</AnimatePresence>
			<span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-r from-black/90 via-black/60 via-45% to-black/10" />
			<AnimatePresence mode="wait" initial={false}>
				<m.div
					key={seriesId}
					animate={{ opacity: 1, x: 0 }}
					initial={{ opacity: 0, x: -slide }}
					exit={{ opacity: 0, x: slide / 2, transition: { duration: 0.1 } }}
					transition={{ duration: 0.25, ease: MOTION_EASE_OUT }}
					className="flex h-full max-w-160 flex-col justify-end gap-1 p-6 max-md:p-4"
				>
					<p className="text-[11.5px] font-semibold tracking-[0.16em] text-white/85 uppercase">{t(found ? "library.hero.pointing" : "library.hero.pickUp")}</p>
					<h2 title={title} className="line-clamp-2 pb-1 font-heading text-[30px] leading-[1.12] font-bold text-balance max-md:text-[23px]">
						{title}
					</h2>
					<p className="truncate text-[13.5px] text-white/85 tabular-nums">
						{titleNative && titleNative !== title && <span className="mr-2 font-heading">{titleNative}</span>}
						{facts}
					</p>
					<div className="mt-2.5 flex flex-wrap items-center gap-2.5">
						{target && next ? (
							<button type="button" onClick={(): void => play(target)} className={cn(FILLED, "tabular-nums")}>
								<PlayIcon aria-hidden weight="fill" className="size-4" />
								{watchText(next, t)}
							</button>
						) : next && next.fileId === null ? (
							<Link to={findPath(item)} className={FILLED}>
								<MagnifyingGlassIcon aria-hidden weight="bold" className="size-4" />
								{t("library.hero.find", { unit: unitName(next, t) })}
							</Link>
						) : (
							<span className="inline-flex h-10 items-center gap-2 rounded-full bg-white/15 px-4.5 text-[14.5px] font-semibold">
								{next && <CheckCircleIcon aria-hidden weight="fill" className="size-4.5" />}
								{next ? t("library.hero.here", { unit: unitName(next, t) }) : nextText(item, words)}
							</span>
						)}
						<HeartButton onArt title={title} on={favorite !== null} onChange={(on): void => edits.setFavorite(item, on)} className="size-10" />
						{waiting > 0 && <span className="text-[13px] text-white/85 tabular-nums">{waitingText(waiting, mode, t)}</span>}
					</div>
				</m.div>
			</AnimatePresence>
		</section>
	);
}
