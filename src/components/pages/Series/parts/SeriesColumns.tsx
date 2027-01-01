import { AnimatePresence, animate, m, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { BellSimpleIcon, CalendarBlankIcon, CaretLeftIcon, CaretRightIcon, InfoIcon, NoteIcon, StackIcon, type Icon } from "@phosphor-icons/react";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import useMediaQuery from "@/utils/hooks/useMediaQuery.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import useTallColumn, { inSight } from "../utils/useTallColumn.ts";
import { CARD } from "./card.ts";

import type { SideCardId, SideColumn } from "../utils/useSideColumn.ts";

/** `xl`: under it the column goes below the page, where there is no width to win. */
const WIDE = "(min-width: 80rem)";
/** With this there is room for a wider column, where the release options have all their buttons in one row. */
const ROOMY = "(min-width: 96rem)";
const OPEN_PX = 360;
const ROOMY_PX = 416;
const STRIP_PX = 52;
/** Room over and under a card the page scrolls to. */
const UNDER_BAR = 92;
const UNDER_CARD = 24;

const GLYPHS: Record<SideCardId, Icon> = { next: CalendarBlankIcon, rule: BellSimpleIcon, releases: StackIcon, note: NoteIcon, details: InfoIcon };

type SeriesColumnsProps = {
	side: SideColumn;
	/** What is in the column, for the strip of icons that stays when it is put away. */
	cards: ReadonlyArray<{ id: SideCardId; name: string }>;
	aside: ReactNode;
	children: ReactNode;
};

/**
 * The page and the column beside it. The column goes to a strip of icons, and the page takes its width bit by bit, so nothing jumps.
 * A column taller than the window moves with the page; an icon of the strip opens its own card and folds the others.
 *
 * @example
 * ```tsx
 * <SeriesColumns side={side} cards={cards} aside={<ReleaseOptions … />}><UnitTabs … /></SeriesColumns>
 * ```
 */
export default function SeriesColumns({ side, cards, aside, children }: SeriesColumnsProps): ReactNode {
	const { open, setOpen, only, wanted } = side;

	// Refs
	const gridRef = useRef<HTMLDivElement>(null);
	const spacerRef = useRef<HTMLDivElement>(null);
	const columnRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();
	const wide = useMediaQuery(WIDE);
	const openPx = useMediaQuery(ROOMY) ? ROOMY_PX : OPEN_PX;
	const reduce = Boolean(useReducedMotion());
	const width = useMotionValue(open ? openPx : STRIP_PX);
	const tallRef = useTallColumn(spacerRef, columnRef, wide);

	useMotionValueEvent(width, "change", paint);

	// Constants
	const whole = open || !wide;
	const toggleText = t(open ? "series.side.hide" : "series.side.show");

	// Functions
	function paint(px: number): void {
		gridRef.current?.style.setProperty("--side", `${String(px)}px`);
	}

	function show(id: SideCardId): void {
		const card = columnRef.current?.querySelector(`[data-fold-card="${id}"]`)?.closest<HTMLElement>("section");
		if (!card) return;
		const top = tallRef.current?.lift(card, reduce) ?? card.getBoundingClientRect().top;
		// The page only moves when the column cannot: it is still under the art of the series, or under the page on a narrow window.
		if (inSight(top)) return;
		const over = top + card.offsetHeight - window.innerHeight + UNDER_CARD;
		const by = top < 0 ? top - UNDER_BAR : Math.min(top - UNDER_BAR, over);
		document.getElementById("enten-main")?.scrollBy({ top: by, behavior: reduce ? "auto" : "smooth" });
	}

	// Memoized Functions
	const paintFirst = useEffectEvent((): void => paint(width.get()));
	const showWanted = useEffectEvent(show);

	// Effects
	// Only the first width; from then on the value itself says so.
	useLayoutEffect(() => paintFirst(), []);

	useEffect(() => {
		const run = animate(width, open ? openPx : STRIP_PX, reduce ? { duration: 0 } : { duration: 0.46, ease: MOTION_EASE_SMOOTH });
		return (): void => run.stop();
	}, [open, openPx, reduce, width]);

	// Once each time a card is asked for.
	useEffect(() => {
		if (wanted) showWanted(wanted.id);
	}, [wanted]);

	return (
		// Not a Motion element: its cards enter with the page, and one in between keeps them from it when the series arrives after the page.
		<div
			ref={gridRef}
			style={{ "--side-open": `${String(openPx)}px` } as CSSProperties}
			className="relative mt-12 grid grid-cols-[minmax(0,1fr)_var(--side)] items-start gap-10 max-xl:grid-cols-1 max-lg:mt-8 max-lg:gap-8"
		>
			<PageShell.Item className="flex min-w-0 flex-col gap-6">{children}</PageShell.Item>
			<PageShell.Item className="relative min-w-0 self-stretch [overflow-anchor:none]">
				{wide && (
					// It stays in sight when the column goes up with the page.
					<div className="sticky top-19 z-10 h-0">
						<button
							type="button"
							data-side-toggle
							title={toggleText}
							aria-expanded={open}
							aria-label={toggleText}
							onClick={(): void => setOpen(!open)}
							className={cn(
								FOCUS_RING,
								"absolute top-5 -left-8.5 grid size-7 place-items-center rounded-full border border-border/70 bg-card text-foreground/70 transition-colors hover:bg-foreground hover:text-background",
							)}
						>
							{open ? <CaretRightIcon aria-hidden weight="bold" className="size-3.5" /> : <CaretLeftIcon aria-hidden weight="bold" className="size-3.5" />}
						</button>
					</div>
				)}
				<div ref={spacerRef} aria-hidden />
				<div ref={columnRef} data-side-column className="xl:sticky xl:top-19 xl:overflow-x-clip">
					<AnimatePresence initial={false} mode="popLayout">
						{whole ? (
							<m.div
								key="cards"
								data-side-cards
								animate={{ opacity: 1, x: 0 }}
								exit={{ opacity: 0, x: reduce ? 0 : 24, transition: { duration: 0.16 } }}
								initial={{ opacity: 0, x: reduce ? 0 : 24 }}
								transition={{ duration: 0.34, ease: MOTION_EASE_SMOOTH }}
								className="flex min-w-0 flex-col gap-4 xl:w-(--side-open)"
							>
								{aside}
							</m.div>
						) : (
							<m.nav
								key="strip"
								data-side-strip
								animate={{ opacity: 1 }}
								initial={{ opacity: 0 }}
								aria-label={t("series.side")}
								exit={{ opacity: 0, transition: { duration: 0.1 } }}
								transition={{ duration: 0.24, delay: reduce ? 0 : 0.16 }}
								className={cn(CARD, "flex w-13 flex-col items-center gap-1 rounded-[22px] p-1")}
							>
								{cards.map(({ id, name }) => {
									const Glyph = GLYPHS[id];
									return (
										<button
											key={id}
											type="button"
											title={name}
											aria-label={name}
											onClick={(): void => {
												only(id);
												// The strip goes away with the button that was pressed.
												requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-fold-card="${id}"]`)?.focus({ preventScroll: true }));
											}}
											className={cn(
												FOCUS_RING,
												"grid size-10.5 place-items-center rounded-[17px] text-foreground/70 transition-colors hover:bg-foreground/8 hover:text-foreground",
											)}
										>
											<Glyph aria-hidden weight="bold" className="size-4.5" />
										</button>
									);
								})}
							</m.nav>
						)}
					</AnimatePresence>
				</div>
			</PageShell.Item>
		</div>
	);
}
