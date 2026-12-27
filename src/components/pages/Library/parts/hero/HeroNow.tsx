import DitherProgress from "@/components/pages/Downloads/parts/DitherProgress.tsx";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import InkHeroCopy from "@/components/ui/cards/ink/parts/InkHeroCopy.tsx";
import { shelfPath, shelfProgress } from "../../utils/shelf.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { standText } from "../../utils/words.ts";
import { cn } from "@/utils/functions/helpers.ts";
import HeartButton from "../HeartButton.tsx";
import EditButton from "../EditButton.tsx";
import GoOnButton from "../GoOnButton.tsx";
import { Link } from "react-router";

import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

const ROUND = "size-10 border border-border/70 bg-card/85 hover:bg-card";

/**
 * The series in the hero, in words: where you are, how far that is, and the button that goes on.
 *
 * Why it does not tell screen readers which card is pointed at: the card with the focus was just read out, and this repeats it.
 *
 * @example
 * ```tsx
 * <HeroNow item={item} pointed={false} edits={edits} />
 * ```
 */
export default function HeroNow({ item, pointed, edits }: { item: LibraryItem; pointed: boolean; edits: LibraryEdits }): ReactNode {
	// Hooks
	const words = useIntl();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const { t, intl } = words;
	const { seriesId, title, favorite } = item;
	const along = shelfProgress(item);

	return (
		<section data-library-left={seriesId} aria-label={t("library.hero.label")}>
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
						eyebrow={t(pointed ? "library.hero.pointing" : "library.hero.pickUp")}
						title={
							<Link to={shelfPath(item)} title={title} className={cn(FOCUS_RING, "line-clamp-2 rounded-md pb-1")}>
								{title}
							</Link>
						}
					>
						{standText(item, words)}
					</InkHeroCopy>
					{along !== null && along > 0 && (
						<div className={cn(SMALL_TEXT_WASH, "mt-4 flex w-full max-w-sm items-center gap-4 text-[13px] font-medium text-foreground/80 tabular-nums")}>
							<DitherProgress motion="still" fraction={along} label={title} className="text-primary" />
							{intl.formatNumber(along, { style: "percent" })}
						</div>
					)}
					<div className="mt-5 flex items-center gap-2">
						<GoOnButton item={item} />
						<HeartButton title={title} on={favorite !== null} onChange={(on): void => edits.setFavorite(item, on)} className={ROUND} />
						<EditButton title={title} onClick={(): void => edits.open(seriesId)} className={ROUND} />
					</div>
				</m.div>
			</AnimatePresence>
		</section>
	);
}
