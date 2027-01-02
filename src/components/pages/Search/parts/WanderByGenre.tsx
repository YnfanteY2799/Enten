import { seriesByGenreOptions, type GenreShelf, type SeriesCard } from "@/api/Search/index.ts";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, m, useReducedMotion, type Variants } from "motion/react";
import { cn, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { seriesKey } from "@/utils/functions/seriesRef.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import { CompassIcon } from "@phosphor-icons/react";
import SectionTitle from "@/components/ui/SectionTitle.tsx";
import DitherCard from "@/components/ui/dither/DitherCard.tsx";
import AnswerWash from "./AnswerWash.tsx";
import FoldToggle from "./FoldToggle.tsx";
import GlideHeight from "./GlideHeight.tsx";
import Fold from "./Fold.tsx";

import type { Mode } from "@/types/common.ts";

type WanderByGenreProps = {
	mode: Mode;
	/** `jumped`: open, and at once, because the page is about to scroll to it. */
	fold: "open" | "folded" | "jumped";
	onFold: (fold: "open" | "folded") => void;
	/** Searches the sources for a series' name. */
	onPick: (query: string) => void;
};

/** One kanji per genre, in the way the sidebar marks its pages. */
const GENRE_MARK: Readonly<Record<string, string>> = {
	Fantasy: "幻",
	Drama: "劇",
	Action: "闘",
	Supernatural: "怪",
	Mystery: "謎",
	Romance: "恋",
	"Sci-Fi": "機",
	Comedy: "笑",
};

/** The genre last looked at, per mode, for this session: coming back to Search shows the same shelf. */
const lastGenre = new Map<Mode, string>();

/** The shelf's covers come in one after another; the old ones only fade. */
const SHELF_VARIANTS: Variants = {
	shown: { opacity: 1, transition: { duration: 0.2, staggerChildren: 0.045 } },
	gone: { opacity: 0, transition: { duration: 0.14 } },
	hidden: { opacity: 0 },
};

const COVER_VARIANTS: Variants = {
	hidden: { opacity: 0, y: 12 },
	shown: { opacity: 1, y: 0, transition: { duration: 0.4, ease: MOTION_EASE_SMOOTH } },
};

/** The name a torrent most likely carries: release groups name series in romaji. */
function searchName(series: SeriesCard): string {
	return series.titleRomaji ?? series.title;
}

/** The card's light: two soft pools in the colours of the shelf's own covers, so each genre reads differently. */
function shelfLight(shelf: GenreShelf): string | undefined {
	const colors = shelf.series.map((series) => series.coverColor).filter((color): color is string => color !== null);
	const first = colors[0];
	if (first === undefined) return undefined;
	const second = colors[2] ?? colors[1] ?? first;
	return [
		`radial-gradient(80% 70% at 100% 0%, color-mix(in srgb, ${first} 24%, transparent), transparent 70%)`,
		`radial-gradient(70% 60% at 0% 100%, color-mix(in srgb, ${second} 16%, transparent), transparent 70%)`,
	].join(", ");
}

/** The ink along the card's top, in the colour of the shelf's first cover. Mixed with the text colour, so it shows on any base. */
function shelfInk(shelf: GenreShelf | null): string | undefined {
	const color = shelf?.series.find((series) => series.coverColor !== null)?.coverColor;
	return color ? `color-mix(in oklab, ${color} 75%, var(--foreground))` : undefined;
}

/** Warms the browser's cache with a shelf's covers, so switching to it shows them at once. */
function preload(shelf: GenreShelf): void {
	for (const series of shelf.series) {
		if (series.cover === null) continue;
		const image = new Image();
		image.referrerPolicy = "no-referrer";
		image.src = series.cover;
	}
}

function Cover({ series, onPick }: { series: SeriesCard; onPick: (query: string) => void }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<m.li variants={COVER_VARIANTS} className="min-w-0">
			<button
				type="button"
				onClick={(): void => onPick(searchName(series))}
				title={t("search.genre.find", { title: searchName(series) })}
				className="group/cover flex w-full flex-col gap-2.5 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-4 focus-visible:ring-offset-card focus-visible:outline-none"
			>
				<span
					className="block aspect-2/3 w-full overflow-hidden rounded-xl bg-muted shadow-[0_10px_24px_-14px_rgb(0_0_0/0.55)] transition-transform duration-300 motion-safe:group-hover/cover:-translate-y-1"
					style={series.coverColor ? { backgroundColor: series.coverColor } : undefined}
				>
					{series.cover !== null && (
						<img
							alt=""
							loading="lazy"
							decoding="async"
							referrerPolicy="no-referrer"
							src={series.cover}
							className="size-full object-cover transition-transform duration-500 motion-safe:group-hover/cover:scale-[1.04]"
						/>
					)}
				</span>
				<span className="flex min-h-[2lh] flex-col text-[13.5px] leading-snug">
					<span className="line-clamp-2 text-foreground transition-colors group-hover/cover:text-primary">{series.title}</span>
					{series.year !== null && <span className="text-[12px] text-muted-foreground tabular-nums">{series.year}</span>}
				</span>
			</button>
		</m.li>
	);
}

/**
 * *Wander by genre* on the open Search page (RC-11), one card like those beside the page: the genres as an index on the left, the chosen one's most popular series on the right.
 * Torrent sources cannot search by genre (Nyaa matches words in release names), so the shelf comes from AniList, and picking a cover
 * searches your sources for its name.
 *
 * Why an index and not tiles: the most popular series lead several genres at once, so tiles on their art all showed the same banner. A
 * shelf is always open, so there is something to pick before any click, and it takes its light from its own covers.
 * Why the series are searched by romaji: release groups name them that way ("Sousou no Frieren"), so the words match more rows.
 * The title folds it away, as in the side cards. The page holds that state, because *Browse by genre* in Plan to Watch opens it too.
 * Keys: the genres are tabs; the arrow keys, Home and End move between them. Hidden outside the desktop app and while AniList cannot be
 * reached: there is nothing to offer without it.
 *
 * @example
 * ```tsx
 * <WanderByGenre mode="anime" fold={fold} onFold={setFold} onPick={(name) => runSearch(name)} />
 * ```
 */
export default function WanderByGenre({ mode, fold, onFold, onPick }: WanderByGenreProps): ReactNode {
	// Refs
	const tabRefs = useRef(new Map<string, HTMLButtonElement>());

	// State
	const [picked, setPicked] = useState<string | null>(() => lastGenre.get(mode) ?? null);

	// Hooks
	const t = useT();
	const baseId = useId();
	const reduced = Boolean(useReducedMotion());
	const { data: shelves = [], isError, isPending } = useQuery({ ...seriesByGenreOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const filled = shelves.filter((entry) => entry.series.length > 0);
	const shelf = filled.find((entry) => entry.genre === picked) ?? filled[0] ?? null;
	const panelId = `${baseId}-panel`;
	const bodyId = `${baseId}-body`;
	const open = fold !== "folded";
	const gone = !isTauriRuntime() || isError || (!isPending && shelf === null);

	// Functions
	function tabId(genre: string): string {
		return `${baseId}-tab-${genre}`;
	}

	function toggle(): void {
		onFold(open ? "folded" : "open");
	}

	function choose(genre: string): void {
		lastGenre.set(mode, genre);
		setPicked(genre);
	}

	function step(key: string, at: number): number | null {
		if (key === "ArrowDown" || key === "ArrowRight") return (at + 1) % filled.length;
		if (key === "ArrowUp" || key === "ArrowLeft") return (at - 1 + filled.length) % filled.length;
		if (key === "Home") return 0;
		if (key === "End") return filled.length - 1;
		return null;
	}

	function onTabKey(event: KeyboardEvent<HTMLDivElement>): void {
		if (shelf === null) return;
		const next = step(event.key, filled.indexOf(shelf));
		const genre = next === null ? undefined : filled[next]?.genre;
		if (genre === undefined) return;
		event.preventDefault();
		choose(genre);
		tabRefs.current.get(genre)?.focus();
	}

	return (
		<Fold open={!gone}>
			<section
				aria-labelledby="wander-by-genre"
				className="relative isolate overflow-hidden rounded-[22px] border border-border/50 bg-card/75 p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/65"
			>
				<AnimatePresence initial={false}>
					{open && shelf !== null && (
						<m.span
							aria-hidden
							key={shelf.genre}
							exit={{ opacity: 0 }}
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							style={{ backgroundImage: shelfLight(shelf) }}
							className="pointer-events-none absolute inset-0 -z-10"
							transition={{ duration: reduced ? 0 : 0.6, ease: MOTION_EASE_SMOOTH }}
						/>
					)}
				</AnimatePresence>
				<div className="pointer-events-none absolute inset-x-0 top-0 -z-10">
					<AnswerWash color={shelfInk(shelf)} />
				</div>
				<div className="flex items-center gap-2">
					<SectionTitle id="wander-by-genre" icon={CompassIcon} mark="分野" onClick={toggle} className="flex-1 cursor-pointer scroll-mt-6 select-none">
						{t("search.genre.title")}
					</SectionTitle>
					<FoldToggle label={t("search.genre.title")} open={open} controls={bodyId} onClick={toggle} />
				</div>
				<Fold open={open} still={fold === "jumped"}>
					<div id={bodyId} className="pt-5">
						<GlideHeight>
							{/* The placeholders fade before the shelf takes their place. */}
							<AnimatePresence mode="wait" initial={false}>
								{shelf === null ? (
									<m.div key="loading" exit={{ opacity: 0 }} transition={{ duration: 0.14 }}>
										<ShelfLoading label={t("search.genre.loading")} />
									</m.div>
								) : (
									<m.div key="shelves" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }} className="@container">
										<div className="grid gap-4 @min-[60rem]:grid-cols-[13.5rem_minmax(0,1fr)] @min-[60rem]:gap-6">
											<div
												role="tablist"
												aria-labelledby="wander-by-genre"
												onKeyDown={onTabKey}
												className="flex flex-wrap gap-1 @min-[60rem]:flex-col @min-[60rem]:flex-nowrap @min-[60rem]:gap-0.5"
											>
												{filled.map((entry) => {
													const active = entry === shelf;
													const mark = GENRE_MARK[entry.genre];
													return (
														<button
															key={entry.genre}
															ref={(node): void => {
																if (node) tabRefs.current.set(entry.genre, node);
																else tabRefs.current.delete(entry.genre);
															}}
															type="button"
															role="tab"
															aria-selected={active}
															aria-controls={panelId}
															id={tabId(entry.genre)}
															tabIndex={active ? 0 : -1}
															onClick={(): void => choose(entry.genre)}
															onPointerEnter={(): void => preload(entry)}
															className={cn(
																"group/tab relative flex items-baseline justify-between gap-4 rounded-full px-4 py-1.5 text-left transition-colors",
																"focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none @min-[60rem]:rounded-2xl",
																active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
															)}
														>
															{/* One mark that glides to the genre picked. */}
															{active && (
																<m.span
																	aria-hidden
																	layoutId={`${baseId}-mark`}
																	transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 460, damping: 38 }}
																	className="absolute inset-0 rounded-[inherit] border border-border/60 bg-foreground/6"
																/>
															)}
															<span className="relative font-heading text-[17px] font-semibold @min-[60rem]:text-[19px]">
																{t(`search.genre.${entry.genre}`)}
															</span>
															{mark !== undefined && (
																<span
																	aria-hidden
																	className={cn(
																		"relative font-heading text-[13px] transition-colors @max-[60rem]:hidden",
																		active ? "text-primary" : "text-muted-foreground/50 group-hover/tab:text-primary/70",
																	)}
																>
																	{mark}
																</span>
															)}
														</button>
													);
												})}
											</div>
											<div
												id={panelId}
												role="tabpanel"
												aria-labelledby={tabId(shelf.genre)}
												className="@container/shelf flex flex-col @min-[60rem]:border-l @min-[60rem]:border-border/50 @min-[60rem]:pl-6"
											>
												<AnimatePresence mode="wait" initial={false}>
													<m.ol
														animate="shown"
														key={shelf.genre}
														variants={SHELF_VARIANTS}
														exit={reduced ? undefined : "gone"}
														initial={reduced ? false : "hidden"}
														className="m-0 grid list-none grid-cols-3 gap-x-4 gap-y-5 p-0 @min-[40rem]/shelf:grid-cols-6"
													>
														{shelf.series.map((series) => (
															<Cover key={seriesKey(series)} series={series} onPick={onPick} />
														))}
													</m.ol>
												</AnimatePresence>
												{/* Under the covers it is about, at the shelf's foot. */}
												<p className="mt-auto pt-5 text-[12.5px] text-muted-foreground">
													{t(mode === "anime" ? "search.genre.caption.anime" : "search.genre.caption.manga")}
												</p>
											</div>
										</div>
									</m.div>
								)}
							</AnimatePresence>
						</GlideHeight>
					</div>
				</Fold>
			</section>
		</Fold>
	);
}

/** Genre widths while they load, so the placeholders read as words of different lengths. */
const TAB_WIDTHS = ["w-24", "w-20", "w-[4.5rem]", "w-32", "w-24", "w-28", "w-20", "w-24"] as const;

/**
 * *Wander by genre* while AniList answers: the genres and one shelf of covers drawn as dithered placeholders, in the places they will take.
 *
 * @example
 * ```tsx
 * <ShelfLoading label="Loading genres" />
 * ```
 */
function ShelfLoading({ label }: { label: string }): ReactNode {
	return (
		<div role="status" aria-label={label} className="@container">
			<div className="grid gap-4 @min-[60rem]:grid-cols-[13.5rem_minmax(0,1fr)] @min-[60rem]:gap-6">
				<div className="flex flex-wrap gap-2 @min-[60rem]:flex-col @min-[60rem]:flex-nowrap @min-[60rem]:gap-3.5 @min-[60rem]:px-4 @min-[60rem]:py-3">
					{TAB_WIDTHS.map((width, index) => (
						<DitherCard key={width + String(index)} index={index} className={cn("aspect-auto h-6 rounded-full", width)} />
					))}
				</div>
				<div className="@container/shelf @min-[60rem]:border-l @min-[60rem]:border-border/50 @min-[60rem]:pl-6">
					<div className="grid grid-cols-3 gap-x-4 gap-y-5 @min-[40rem]/shelf:grid-cols-6">
						{[0, 1, 2, 3, 4, 5].map((index) => (
							<div key={index} className="flex flex-col gap-2.5">
								<DitherCard index={index} />
								<DitherCard index={index} className="aspect-auto h-3 w-4/5 rounded-full" />
								<DitherCard index={index} className="aspect-auto h-2.5 w-2/5 rounded-full" />
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
