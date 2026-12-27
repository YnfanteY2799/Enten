import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { standText } from "../../utils/words.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { shelfPath } from "../../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";
import HeartButton from "../HeartButton.tsx";
import EditButton from "../EditButton.tsx";
import GoOnButton from "../GoOnButton.tsx";
import { Link } from "react-router";

import type { LibraryEdits } from "../../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * The series on the stage: the one you left off at, or the one you point at, with the button that goes on.
 *
 * Why it does not tell screen readers which card is pointed at: the card with the focus was just read out, and this repeats it.
 *
 * @example
 * ```tsx
 * <StageNow item={item} pointed={false} edits={edits} />
 * ```
 */
export default function StageNow({ item, pointed, edits }: { item: LibraryItem; pointed: boolean; edits: LibraryEdits }): ReactNode {
	// Hooks
	const words = useIntl();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const { t } = words;
	const { seriesId, title, favorite } = item;

	return (
		<section
			data-library-left={seriesId}
			aria-label={t("library.hero.label")}
			className="absolute bottom-32.5 left-10 w-[min(29.5rem,50%)] max-md:left-4 max-md:w-[calc(100%-2rem)] 2xl:left-14"
		>
			<AnimatePresence mode="wait" initial={false}>
				<m.div
					key={seriesId}
					animate={{ opacity: 1, y: 0 }}
					initial={{ opacity: 0, y: reduce ? 0 : 8 }}
					transition={{ duration: reduce ? 0 : 0.22, ease: MOTION_EASE_OUT }}
					exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.08 } }}
				>
					<p className="text-[13px] text-muted-foreground">{t(pointed ? "library.hero.pointing" : "library.hero.pickUp")}</p>
					<h2 className="mt-0.5 font-heading text-[24px] leading-tight font-bold">
						<Link to={shelfPath(item)} title={title} className={cn(FOCUS_RING, "line-clamp-2 rounded-md pb-0.5")}>
							{title}
						</Link>
					</h2>
					<p className="truncate text-[13px] tabular-nums">{standText(item, words)}</p>
					<div className="mt-3 flex items-center gap-1.5">
						<GoOnButton item={item} />
						<HeartButton title={title} on={favorite !== null} onChange={(on): void => edits.setFavorite(item, on)} className="size-10" />
						<EditButton title={title} onClick={(): void => edits.open(seriesId)} className="size-10" />
					</div>
				</m.div>
			</AnimatePresence>
		</section>
	);
}
