import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { shelfPath } from "../../utils/shelf.ts";
import { cn } from "@/utils/functions/helpers.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { Link } from "react-router";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

type HeroCoversProps = {
	shown: LibraryItem;
	/** The others you are on, the last touched first. */
	others: ReadonlyArray<LibraryItem>;
	onPick: (seriesId: number) => void;
};

/**
 * The cover of the series in the hero, and the others you are on as small ones beside it. A press on one brings it forward.
 *
 * @example
 * ```tsx
 * <HeroCovers shown={item} others={standing(items, item.seriesId)} onPick={setChosen} />
 * ```
 */
export default function HeroCovers({ shown, others, onPick }: HeroCoversProps): ReactNode {
	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());

	return (
		<div className="flex shrink-0 items-end gap-6 @max-[42rem]:hidden">
			{others.length > 0 && (
				<ul aria-label={t("library.hero.others")} className="m-0 flex list-none gap-3 p-0 @max-[57rem]:hidden">
					{others.map((item) => (
						<li key={item.seriesId}>
							<button
								type="button"
								title={item.title}
								aria-label={item.title}
								onClick={(): void => onPick(item.seriesId)}
								className={cn(
									FOCUS_RING,
									"block aspect-2/3 w-19 overflow-hidden rounded-[12px] opacity-80 ring-1 ring-foreground/10 transition-[opacity,transform] duration-300 hover:-translate-y-1 hover:opacity-100 motion-reduce:transition-none",
								)}
							>
								<ShelfPicture item={item} className="size-full" />
							</button>
						</li>
					))}
				</ul>
			)}
			<Link
				data-sky-aside
				tabIndex={-1}
				aria-hidden
				to={shelfPath(shown)}
				className="relative block aspect-2/3 h-66 overflow-hidden rounded-[20px] shadow-[0_24px_48px_-24px_rgb(0_0_0/0.7)] ring-1 ring-foreground/10 max-md:h-56"
			>
				<AnimatePresence initial={false}>
					<m.span
						key={shown.seriesId}
						exit={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						initial={{ opacity: 0 }}
						className="absolute inset-0"
						transition={{ duration: reduce ? 0 : 0.35, ease: MOTION_EASE_OUT }}
					>
						<ShelfPicture item={shown} className="size-full" />
					</m.span>
				</AnimatePresence>
			</Link>
		</div>
	);
}
