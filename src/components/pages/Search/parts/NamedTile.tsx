import { BookmarkSimpleIcon, BookOpenIcon, CheckIcon, MagnifyingGlassIcon, SpinnerGapIcon } from "@phosphor-icons/react";
import { useId, useState, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { GLYPHS, shelfProgress } from "@/components/pages/Library/utils/shelf.ts";
import { countText } from "@/components/pages/Library/utils/words.ts";
import SeriesCover from "@/components/pages/Series/parts/SeriesCover.tsx";
import CardMarks from "@/components/pages/Home/parts/CardMarks.tsx";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { searchName, seriesFacts } from "../utils/index.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { genreName } from "@/utils/i18n/genre.ts";
import { cn } from "@/utils/functions/helpers.ts";
import InkEdge from "./InkEdge.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type NamedTileProps = {
	mode: Mode;
	series: SeriesCard;
	/** What it is in the library. */
	item: LibraryItem | null;
	/** Its place in its row, from 0: each comes in a little after the one before. */
	place: number;
	/** The one Tab lands on, and its buttons after it. */
	stop: boolean;
	onStop: () => void;
	/** It is being opened, or kept as the pick. */
	busy: boolean;
	onOpen: () => void;
	/** The covers are the choice of *Pick series*: nothing else can be done with them. */
	picking: boolean;
	/** Searches the sources for its name. */
	onFind: (query: string) => void;
	planning: boolean;
	onPlan: () => void;
};

/** On a picture, so they do not follow the theme. Without a pointer to hover with they are always there, and bring their own ground. */
const TOOL = cn(
	FOCUS_RING,
	"pointer-events-auto relative inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white/16 text-[12.5px] font-semibold text-white transition-colors after:absolute after:-inset-1 hover:bg-white hover:text-black pointer-coarse:bg-black/70",
);

/** The ink in the colour of the cover, dark enough for white words on any of them. */
function inkOf({ coverColor }: SeriesCard): string {
	return `color-mix(in oklab, ${coverColor ?? "var(--primary)"} 30%, black)`;
}

/**
 * A series in *More with this name*: its cover, and how far you are with it when it is yours. Pointed at, or with the focus, ink rises from
 * the foot of the cover with what tells it from the others of its name (the original title, who made it, how long it is), and two buttons:
 * look for it in the sources, and plan it.
 *
 * Trap: the ink repeats nothing to screen readers. They get the same facts as the description of the cover.
 *
 * @example
 * ```tsx
 * <NamedTile mode="anime" series={series} item={owned.get(seriesKey(series)) ?? null} place={0} stop onStop={…} busy={false} onOpen={…} picking={false} onFind={search} planning={false} onPlan={…} />
 * ```
 */
export default function NamedTile(props: NamedTileProps): ReactNode {
	// Props
	const { mode, series, item, place, stop, onStop, busy, onOpen, picking, onFind, planning, onPlan } = props;

	// State
	/** The pointer or the keyboard is on it. */
	const [near, setNear] = useState<boolean>(false);

	// Hooks
	const words = useIntl();
	const { t } = words;
	const aboutId = useId();
	const reduced = Boolean(useReducedMotion());

	// Constants
	const { title, titleNative, studio, genres, format, year } = series;
	const native = titleNative !== title ? titleNative : null;
	const facts = seriesFacts(series, mode, words);
	const kinds = genres
		.slice(0, 2)
		.map((genre) => genreName(genre, t))
		.join(", ");
	const line = [format && t("library.format", { format }), year].filter(Boolean).join(" · ");
	const status = item && t(`library.status.${item.status}`, { mode });
	const count = item && item.done > 0 && item.status !== "completed" ? countText(item, t) : "";
	const Glyph = item && (item.status === "current" && mode === "manga" ? BookOpenIcon : GLYPHS[item.status]);
	const along = item && item.status !== "completed" ? (shelfProgress(item) ?? undefined) : undefined;
	const tab = stop ? 0 : -1;

	// Functions
	function onFocus({ target }: FocusEvent<HTMLElement>): void {
		if (target.matches(":focus-visible")) setNear(true);
	}

	function onBlur({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>): void {
		if (!currentTarget.contains(relatedTarget) && !currentTarget.matches(":hover")) setNear(false);
	}

	function onPointerLeave({ currentTarget }: PointerEvent<HTMLElement>): void {
		if (currentTarget.querySelector(":focus-visible") === null) setNear(false);
	}

	return (
		<m.li
			onBlur={onBlur}
			onFocus={onFocus}
			data-near={near ? "" : undefined}
			onPointerLeave={onPointerLeave}
			onPointerEnter={({ pointerType }): void => setNear(pointerType !== "touch")}
			animate={{ opacity: 1, y: 0 }}
			initial={reduced ? false : { opacity: 0, y: 10 }}
			transition={{ duration: 0.36, ease: MOTION_EASE_SMOOTH, delay: place * 0.028 }}
			className="group/tile relative min-w-0"
		>
			<button
				type="button"
				data-shelf-link
				tabIndex={tab}
				onFocus={onStop}
				onClick={onOpen}
				aria-busy={busy}
				aria-describedby={aboutId}
				className={cn(FOCUS_RING, "block w-full cursor-pointer rounded-[16px] text-left")}
			>
				<span className="relative block overflow-hidden rounded-[16px] shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)]">
					<SeriesCover
						series={series}
						className={cn(
							"aspect-2/3 w-full rounded-[inherit] shadow-none transition-[scale,opacity] duration-500 ease-out group-data-near/tile:scale-[1.035] motion-reduce:transition-none",
							busy && "opacity-60",
						)}
					/>
					<CardMarks progress={along} />
				</span>
				<span title={title} className="mt-2.5 line-clamp-2 text-[14px] leading-snug font-semibold transition-colors group-data-near/tile:text-primary">
					{title}
				</span>
				<span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground tabular-nums">{line}</span>
			</button>
			<span id={aboutId} hidden>
				{[status && `${t("search.row.inLibrary")}: ${status} ${count}`.trim(), native, studio, facts, kinds].filter(Boolean).join(". ")}
			</span>
			{/* As big as the cover, and over it. A press goes through to the cover, but for the buttons. */}
			<div className="pointer-events-none absolute inset-x-0 top-0 aspect-2/3 overflow-hidden rounded-[16px]">
				<AnimatePresence>
					{near && (
						<m.div
							aria-hidden
							key="ink"
							exit={reduced ? { opacity: 0 } : { y: "100%" }}
							initial={reduced ? { opacity: 0 } : { y: "100%" }}
							animate={{ y: 0, opacity: 1 }}
							style={{ color: inkOf(series) }}
							className="absolute inset-x-0 bottom-0"
							transition={{ duration: reduced ? 0 : 0.34, ease: MOTION_EASE_SMOOTH }}
						>
							<InkEdge />
							<div className="bg-current px-3 pb-13">
								<div className="flex flex-col gap-0.5 text-[12px] leading-snug text-white/85 tabular-nums">
									{native && <span className="mb-0.5 line-clamp-2 font-heading text-[14px] font-semibold text-white">{native}</span>}
									{studio && <span className="truncate">{studio}</span>}
									{facts && <span className="line-clamp-2">{facts}</span>}
									{kinds && <span className="truncate">{kinds}</span>}
								</div>
							</div>
							{picking && (
								<span className="absolute inset-x-2 bottom-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-white text-[12.5px] font-semibold text-black">
									<CheckIcon weight="bold" className="size-4" />
									{t("search.named.this")}
								</span>
							)}
						</m.div>
					)}
				</AnimatePresence>
				<AnimatePresence initial={false}>
					{status && Glyph && (
						<m.span
							aria-hidden
							key="mine"
							exit={{ opacity: 0, scale: 0.8 }}
							initial={{ opacity: 0, scale: 0.8 }}
							animate={{ opacity: 1, scale: 1 }}
							transition={{ duration: reduced ? 0 : 0.24, ease: MOTION_EASE_SMOOTH }}
							className="absolute top-2 left-2 inline-flex h-6 max-w-[calc(100%-1rem)] items-center gap-1 rounded-full bg-primary px-2 text-[11.5px] font-semibold text-primary-foreground tabular-nums"
						>
							<Glyph weight="fill" className="size-3 shrink-0" />
							<span className="truncate">{status}</span>
							{count && <span className="shrink-0">{count}</span>}
						</m.span>
					)}
				</AnimatePresence>
				{!picking && (
					<div
						className={cn(
							"absolute inset-x-2 bottom-2 flex gap-1.5 transition-[opacity,visibility] duration-200 motion-reduce:transition-none",
							!near && "pointer-fine:invisible pointer-fine:opacity-0",
						)}
					>
						<button
							type="button"
							data-find
							tabIndex={tab}
							onClick={(): void => onFind(searchName(series))}
							title={t("search.genre.find", { title: searchName(series) })}
							aria-label={t("search.genre.find", { title: searchName(series) })}
							className={cn(TOOL, "min-w-0 flex-1 px-2.5")}
						>
							<MagnifyingGlassIcon aria-hidden weight="bold" className="size-4 shrink-0" />
							<span className="truncate">{t("search.query.submit")}</span>
						</button>
						{item === null && (
							<button
								type="button"
								data-plan
								tabIndex={tab}
								aria-disabled={planning}
								title={t("series.plan.hint")}
								aria-label={`${t("series.plan")}: ${title}`}
								onClick={({ currentTarget }): void => {
									// The button goes once it is planned, and the focus stays on the series.
									currentTarget.closest("li")?.querySelector<HTMLElement>("[data-shelf-link]")?.focus({ preventScroll: true });
									onPlan();
								}}
								className={cn(TOOL, "w-9 shrink-0")}
							>
								{planning ? <PlanSpinner still={reduced} /> : <BookmarkSimpleIcon aria-hidden weight="bold" className="size-4" />}
							</button>
						)}
					</div>
				)}
			</div>
		</m.li>
	);
}

function PlanSpinner({ still }: { still: boolean }): ReactNode {
	return (
		<m.span aria-hidden animate={still ? undefined : { rotate: 360 }} transition={{ duration: 0.9, ease: "linear", repeat: Infinity }} className="inline-flex">
			<SpinnerGapIcon weight="bold" className="size-4" />
		</m.span>
	);
}
