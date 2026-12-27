import DitherProgress from "@/components/pages/Downloads/parts/DitherProgress.tsx";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { ArrowUUpLeftIcon, TrashIcon, type Icon } from "@phosphor-icons/react";
import { shelfPath, shelfProgress } from "../../utils/shelf.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { cn, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { seenBytes, seenLine } from "../../utils/space.ts";
import { standText } from "../../utils/words.ts";
import HeartButton from "../HeartButton.tsx";
import ShareButton from "../ShareButton.tsx";
import EditButton from "../EditButton.tsx";
import GoOnButton from "../GoOnButton.tsx";
import { Link } from "react-router";

import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type HeroNowProps = {
	item: LibraryItem;
	edits: LibraryEdits;
	/** Says what it takes on this computer, with the bin at hand. */
	space?: boolean;
	/** Back to the words about the whole library. */
	onClose: () => void;
};

const ROUND = "size-10 border border-border/70 bg-card/85 hover:bg-card";

function Round({ icon: Glyph, label, onClick, className }: { icon: Icon; label: string; onClick: () => void; className?: string }): ReactNode {
	return (
		<button
			type="button"
			title={label}
			onClick={onClick}
			aria-label={label}
			className={cn(
				FOCUS_RING,
				"grid shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
				ROUND,
				className,
			)}
		>
			<Glyph aria-hidden weight="bold" className="size-4.5" />
		</button>
	);
}

/**
 * The series you point at, in the hero, in words: where you are, how far that is, and the button that goes on. In *Space* it says how much room
 * it takes instead.
 *
 * Why it does not tell screen readers which card is pointed at: the card with the focus was just read out, and this repeats it.
 *
 * @example
 * ```tsx
 * <HeroNow item={item} edits={edits} onClose={back} />
 * ```
 */
export default function HeroNow({ item, edits, space = false, onClose }: HeroNowProps): ReactNode {
	// Hooks
	const words = useIntl();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const { t, intl } = words;
	const { seriesId, title, favorite, bytes, mode } = item;
	const along = shelfProgress(item);
	const seen = seenBytes(item);

	// Functions
	function sizeText(): string {
		if (bytes === 0) return t("library.space.none");
		const all = t("library.space.one", { size: formatSizeBytes(bytes) });
		return seen > 0 ? `${all} ${seenLine(seen, bytes, mode, t)}` : all;
	}

	return (
		<section data-library-left={seriesId} aria-label={t("library.hero.pointing")}>
			<AnimatePresence mode="wait" initial={false}>
				<m.div
					key={seriesId}
					animate={{ opacity: 1, y: 0 }}
					initial={{ opacity: 0, y: reduce ? 0 : 8 }}
					transition={{ duration: reduce ? 0 : 0.22, ease: MOTION_EASE_OUT }}
					exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.08 } }}
				>
					<InkHeroCopy
						titleAs="h2"
						descriptionOnMobile
						eyebrow={t(space ? "library.hero.view.space" : "library.hero.pointing")}
						title={
							<Link to={shelfPath(item)} title={title} className={cn(FOCUS_RING, "line-clamp-2 rounded-md pb-1")}>
								{title}
							</Link>
						}
					>
						{space ? sizeText() : standText(item, words)}
					</InkHeroCopy>
					{!space && along !== null && along > 0 && (
						<div className={cn(SMALL_TEXT_WASH, "mt-4 flex w-full max-w-sm items-center gap-4 text-[13px] font-medium text-foreground/80 tabular-nums")}>
							<DitherProgress motion="still" fraction={along} label={title} className="text-primary" />
							{intl.formatNumber(along, { style: "percent" })}
						</div>
					)}
					<div className="mt-5 flex items-center gap-2">
						<GoOnButton item={item} />
						<HeartButton title={title} on={favorite !== null} onChange={(on): void => edits.setFavorite(item, on)} className={ROUND} />
						{space ? (
							<Round
								icon={TrashIcon}
								label={t("library.remove.label", { name: title })}
								onClick={(): void => edits.remove(item)}
								className="hover:text-destructive"
							/>
						) : (
							<EditButton title={title} onClick={(): void => edits.open(seriesId)} className={ROUND} />
						)}
						<ShareButton item={item} onClick={(): void => edits.share(seriesId)} className={ROUND} />
						<Round icon={ArrowUUpLeftIcon} label={t("library.hero.back")} onClick={onClose} />
					</div>
				</m.div>
			</AnimatePresence>
		</section>
	);
}
