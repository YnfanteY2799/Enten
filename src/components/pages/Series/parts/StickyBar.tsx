import { AnimatePresence, m, useMotionValueEvent, useReducedMotion, type MotionValue } from "motion/react";
import useCountDraft from "@/components/pages/Library/utils/useCountDraft.ts";
import HeartButton from "@/components/pages/Library/parts/HeartButton.tsx";
import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import useSections from "../utils/useSections.ts";
import { useState, type ReactNode } from "react";
import { cn } from "@/utils/functions/helpers.ts";
import PrimaryAction from "./PrimaryAction.tsx";
import SeriesCover from "./SeriesCover.tsx";
import QuickCount from "./QuickCount.tsx";
import StatusMenu from "./StatusMenu.tsx";

import type { SeriesPageModel } from "../utils/useSeriesPage.ts";

/** By here the title has left the screen. */
const SHOW_PX = 430;

/** The parts of the page that can be jumped to, by their id. */
const PARTS = ["series-units", "series-credits", "series-story", "series-related", "series-recommended", "series-adaptations"];

type StickyBarProps = {
	page: SeriesPageModel;
	scrollY: MotionValue<number>;
	/** *Edit progress*. */
	onEdit: () => void;
	/** The last of the buttons: *More*. */
	children: ReactNode;
};

/**
 * What the top of the page had, in a slim bar that comes in once it has scrolled away: the series (a press goes back up), the parts of the page,
 * your count and shelf, the heart, and what to watch next. How far you are is the line along its foot.
 *
 * The bar drops what has no room: first the parts, then the shelf, then the heart. The count and the main button stay.
 *
 * Trap: it takes no room of its own, so nothing under it moves when it comes and goes.
 *
 * @example
 * ```tsx
 * <StickyBar page={page} scrollY={scrollY} onEdit={edit}><HeroMenu compact page={page} … /></StickyBar>
 * ```
 */
export default function StickyBar({ page, scrollY, onEdit, children }: StickyBarProps): ReactNode {
	// State
	const [shown, setShown] = useState<boolean>(false);

	// Hooks
	const t = useT();
	const reduce = Boolean(useReducedMotion());
	const { here, current, go } = useSections(PARTS, scrollY, reduce);
	const count = useCountDraft(page.done, page.setDone);
	useMotionValueEvent(scrollY, "change", (at) => setShown(at > SHOW_PX));

	// Constants
	const { detail, edits, done, total, next } = page;
	const { series, mode, counted, favorite } = detail;
	const { title, seriesId } = series;
	const names: Record<string, string> = {
		"series-units": t(`series.tab.${counted === "volume" ? "volumes" : mode === "anime" ? "episodes" : "chapters"}`),
		"series-credits": t("people.credits"),
		"series-story": t("series.story.title", { mode }),
		"series-related": t("series.related", { mode }),
		"series-recommended": t("series.recommended.short"),
		"series-adaptations": t("series.adaptations", { mode: mode === "anime" ? "manga" : "anime" }),
	};

	// Functions
	function goUp(): void {
		document.getElementById("enten-main")?.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
	}

	return (
		<div className="sticky top-2 z-30 h-0">
			<AnimatePresence>
				{shown && (
					<m.div
						data-series-bar
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: reduce ? 0 : -10, transition: { duration: 0.14 } }}
						initial={{ opacity: 0, y: reduce ? 0 : -14 }}
						transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
						className="@container relative overflow-clip rounded-[20px] border border-border/60 bg-background/92 shadow-[0_16px_36px_-24px_rgb(0_0_0/0.7)] backdrop-blur-md"
					>
						<div className="flex h-14 items-center gap-3 pr-2.5 pl-2">
							<button
								type="button"
								data-bar-top
								onClick={goUp}
								title={t("series.bar.top")}
								aria-label={`${title}. ${t("series.bar.top")}`}
								className={cn(
									FOCUS_RING,
									"flex min-w-0 shrink items-center gap-3 rounded-xl pr-2 text-left transition-colors hover:bg-foreground/6 @max-6xl:flex-1",
								)}
							>
								<SeriesCover series={series} className="h-10 w-7 shrink-0 rounded-lg shadow-none" />
								<span className="min-w-0 truncate font-heading text-[18px] font-semibold">{title}</span>
							</button>
							{/* One line high and wrapping: a name that does not fit falls to a second line, which is not seen, and never runs into the count. */}
							<nav aria-label={t("series.bar.parts")} className="flex h-9 min-w-0 flex-1 flex-wrap gap-x-0.5 overflow-hidden @max-6xl:hidden">
								{here.length > 1 &&
									here.map((id) => (
										<button
											key={id}
											type="button"
											onClick={(): void => go(id)}
											aria-current={id === current ? "location" : undefined}
											className={cn(
												FOCUS_RING,
												"relative h-9 shrink-0 rounded-full px-3 text-[13.5px] transition-colors",
												id === current ? "font-semibold text-foreground" : "font-medium text-muted-foreground hover:text-foreground",
											)}
										>
											{id === current && (
												<m.span
													aria-hidden
													layoutId={reduce ? undefined : "series-bar-part"}
													className="absolute inset-0 -z-10 rounded-full bg-foreground/9"
													transition={{ duration: 0.28, ease: MOTION_EASE_OUT }}
												/>
											)}
											{names[id]}
										</button>
									))}
							</nav>
							<QuickCount compact page={page} count={count} />
							<button
								type="button"
								onClick={onEdit}
								title={t("series.progress.edit")}
								aria-label={t("series.progress.edit")}
								className={cn(
									FOCUS_RING,
									"grid size-9 shrink-0 place-items-center rounded-full text-foreground/70 hover:bg-foreground/8 hover:text-foreground @max-xl:hidden",
								)}
							>
								<PencilSimpleIcon aria-hidden weight="bold" className="size-4" />
							</button>
							<span className="flex shrink-0 items-center gap-1.5 @max-3xl:hidden">
								<StatusMenu compact page={page} />
								<HeartButton
									title={title}
									on={favorite}
									className="size-9"
									onChange={(on): void => edits.setFavorite({ seriesId: seriesId ?? 0, title }, on)}
								/>
								{children}
							</span>
							{/* Finished or up to date: the shelf beside it says so already. */}
							{next && <PrimaryAction compact page={page} />}
						</div>
						{total !== null && total > 0 && (
							<span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-foreground/10">
								<span
									style={{ transform: `scaleX(${String(Math.min(1, done / total))})` }}
									className="block size-full origin-left bg-primary transition-transform duration-500 ease-out motion-reduce:transition-none"
								/>
							</span>
						)}
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
}
