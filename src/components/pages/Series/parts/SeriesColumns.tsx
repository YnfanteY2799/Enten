import { AnimatePresence, animate, m, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { CalendarBlankIcon, CaretLeftIcon, CaretRightIcon, InfoIcon, NoteIcon, StackIcon, type Icon } from "@phosphor-icons/react";
import { MOTION_EASE_SMOOTH } from "@/components/ui/animated/shared/motion-presets.ts";
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import useMediaQuery from "@/utils/hooks/useMediaQuery.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import useEdges from "../utils/useEdges.ts";
import { CARD } from "./card.ts";

import type { SideCardId, SideColumn } from "../utils/useSideColumn.ts";

/** Taller than the window it scrolls on its own, without a scrollbar: the edge that has more behind it fades. */
const SCROLLS = cn(
	"xl:max-h-[calc(100dvh-6rem)] xl:w-(--side-open) xl:scrollbar-none xl:overflow-y-auto xl:overscroll-contain xl:rounded-[26px] xl:[&::-webkit-scrollbar]:hidden",
	"xl:data-[more=below]:mask-[linear-gradient(to_bottom,#000_calc(100%-2.5rem),transparent)]",
	"xl:data-[more=above]:mask-[linear-gradient(to_bottom,transparent,#000_2.5rem)]",
	"xl:data-[more=both]:mask-[linear-gradient(to_bottom,transparent,#000_2.5rem,#000_calc(100%-2.5rem),transparent)]",
);

/** `xl`: under it the column goes below the page, where there is no width to win. */
const WIDE = "(min-width: 80rem)";
/** With this there is room for a wider column, where the release options have all their buttons in one row. */
const ROOMY = "(min-width: 96rem)";
const OPEN_PX = 360;
const ROOMY_PX = 416;
const STRIP_PX = 52;

const GLYPHS: Record<SideCardId, Icon> = { next: CalendarBlankIcon, releases: StackIcon, note: NoteIcon, details: InfoIcon };

type SeriesColumnsProps = {
	side: SideColumn;
	/** What is in the column, for the strip of icons that stays when it is put away. */
	cards: ReadonlyArray<{ id: SideCardId; name: string }>;
	aside: ReactNode;
	children: ReactNode;
};

/**
 * The page and the column beside it. The column goes to a strip of icons, and the page takes its width bit by bit, so nothing jumps.
 *
 * @example
 * ```tsx
 * <SeriesColumns side={side} cards={cards} aside={<ReleaseOptions … />}><UnitTabs … /></SeriesColumns>
 * ```
 */
export default function SeriesColumns({ side, cards, aside, children }: SeriesColumnsProps): ReactNode {
	const { open, setOpen, reveal } = side;

	// Refs
	const gridRef = useRef<HTMLDivElement>(null);
	const cardsRef = useRef<HTMLDivElement>(null);

	// Hooks
	const t = useT();
	const wide = useMediaQuery(WIDE);
	const openPx = useMediaQuery(ROOMY) ? ROOMY_PX : OPEN_PX;
	const reduce = Boolean(useReducedMotion());
	const width = useMotionValue(open ? openPx : STRIP_PX);

	useMotionValueEvent(width, "change", paint);

	// Constants
	const whole = open || !wide;
	useEdges(cardsRef, whole);
	const toggleText = t(open ? "series.side.hide" : "series.side.show");

	// Functions
	function paint(px: number): void {
		gridRef.current?.style.setProperty("--side", `${String(px)}px`);
	}

	// Effects
	// biome-ignore lint/correctness/useExhaustiveDependencies: only the first width; from then on the value itself says so.
	useLayoutEffect(() => paint(width.get()), []);

	useEffect(() => {
		const run = animate(width, open ? openPx : STRIP_PX, reduce ? { duration: 0 } : { duration: 0.46, ease: MOTION_EASE_SMOOTH });
		return (): void => run.stop();
	}, [open, openPx, reduce, width]);

	return (
		// Not a Motion element: its cards enter with the page, and one in between keeps them from it when the series arrives after the page.
		<div
			ref={gridRef}
			style={{ "--side-open": `${String(openPx)}px` } as CSSProperties}
			className="relative mt-12 grid grid-cols-[minmax(0,1fr)_var(--side)] items-start gap-10 max-xl:grid-cols-1 max-lg:mt-8 max-lg:gap-8"
		>
			<PageShell.Item className="flex min-w-0 flex-col gap-6">{children}</PageShell.Item>
			<PageShell.Item className="relative min-w-0 xl:sticky xl:top-19">
				{wide && (
					<button
						type="button"
						data-side-toggle
						title={toggleText}
						aria-expanded={open}
						aria-label={toggleText}
						onClick={(): void => setOpen(!open)}
						className={cn(
							FOCUS_RING,
							"absolute top-5 -left-8.5 z-10 grid size-7 place-items-center rounded-full border border-border/70 bg-card text-foreground/70 transition-colors hover:bg-foreground hover:text-background",
						)}
					>
						{open ? <CaretRightIcon aria-hidden weight="bold" className="size-3.5" /> : <CaretLeftIcon aria-hidden weight="bold" className="size-3.5" />}
					</button>
				)}
				<div className="xl:overflow-x-clip">
					<AnimatePresence initial={false} mode="popLayout">
						{whole ? (
							<m.div
								key="cards"
								ref={cardsRef}
								data-side-cards
								animate={{ opacity: 1, x: 0 }}
								exit={{ opacity: 0, x: reduce ? 0 : 24, transition: { duration: 0.16 } }}
								initial={{ opacity: 0, x: reduce ? 0 : 24 }}
								transition={{ duration: 0.34, ease: MOTION_EASE_SMOOTH }}
								className={cn("flex min-w-0 flex-col gap-4", SCROLLS)}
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
												setOpen(true);
												reveal(id);
												// The strip goes away with the button that was pressed.
												requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-fold-card="${id}"]`)?.focus());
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
