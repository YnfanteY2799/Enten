import { cellOf, DAY_CELLS, paintWeek, speedAt, type WeekSpeed } from "@/utils/functions/schedule.ts";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";

type WeekGridProps = {
	/** 336 letters (`readWeek`). */
	week: string;
	/** What the pointer and the space bar paint. */
	brush: WeekSpeed;
	now: number;
	/** Nothing counts now: it is drawn paler, and can still be painted. */
	resting: boolean;
	onPaint: (week: string) => void;
};

const DAYS = [0, 1, 2, 3, 4, 5, 6];
/** An hour is written over every third one. */
const HOURS = [0, 3, 6, 9, 12, 15, 18, 21];
/** The height says the speed as well as the colour. */
const FILL: Record<WeekSpeed, string> = { f: "h-full bg-primary", s: "h-[42%] bg-primary/75", p: "h-0" };
const MOVES: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -DAY_CELLS, ArrowDown: DAY_CELLS };

/** One half hour as it is drawn in the week, for the brushes too. */
export function SpeedMark({ speed, className }: { speed: WeekSpeed; className?: string }): ReactNode {
	return (
		<span aria-hidden className={cn("flex items-end overflow-hidden rounded-[3px] bg-foreground/12", className)}>
			<span className={cn("block w-full", FILL[speed])} />
		</span>
	);
}

/**
 * The week in half hours (F29). Drag over it to paint a block of hours on one day or several; the name of a day paints the whole day. With the
 * keyboard the arrows move, and the space bar paints. With Shift the arrows paint on their way.
 *
 * Trap: a drag is saved when it ends. Until then only this component knows of it.
 *
 * @example
 * ```tsx
 * <WeekGrid week={readWeek(bandwidth.week)} brush="s" now={now} resting={false} onPaint={(week) => patch({ week })} />
 * ```
 */
export default function WeekGrid({ week, brush, now, resting, onPaint }: WeekGridProps): ReactNode {
	// Refs
	const gridRef = useRef<HTMLDivElement>(null);

	// State
	/** The first and the last half hour of the block that is being drawn. */
	const [drag, setDrag] = useState<readonly [number, number] | null>(null);
	const [stop, setStop] = useState<number>(0);

	// Hooks
	const { t, intl } = useIntl();

	// Constants
	const shown = drag ? paintWeek(week, drag[0], drag[1], brush) : week;
	const current = cellOf(new Date(now));

	// Functions
	/** The 4th of January 2027 is a Monday. */
	function dayName(day: number, width: "short" | "long"): string {
		return intl.formatDate(new Date(2027, 0, 4 + day), { weekday: width });
	}

	function hourText(half: number): string {
		return intl.formatDate(new Date(2027, 0, 4, 0, half * 30), { hour: "2-digit", minute: "2-digit" });
	}

	function cellUnder(event: PointerEvent): number | null {
		const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-cell]")?.dataset.cell;
		return cell === undefined ? null : Number(cell);
	}

	function start(event: PointerEvent): void {
		const cell = cellUnder(event);
		if (cell === null || event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		setStop(cell);
		setDrag([cell, cell]);
	}

	function move(event: PointerEvent): void {
		if (!drag) return;
		const cell = cellUnder(event);
		if (cell !== null && cell !== drag[1]) setDrag([drag[0], cell]);
	}

	function end(): void {
		if (drag && shown !== week) onPaint(shown);
		setDrag(null);
	}

	function onKeyDown(event: KeyboardEvent): void {
		const by = MOVES[event.key];
		const next = by === undefined ? stop : stop + by;
		if (event.key === " " || event.key === "Enter") onPaint(paintWeek(week, stop, stop, brush));
		else if (by === undefined || next < 0 || next >= week.length) return;
		else if (event.shiftKey) onPaint(paintWeek(week, stop, next, brush));
		event.preventDefault();
		setStop(next);
		gridRef.current?.querySelector<HTMLElement>(`[data-cell="${String(next)}"]`)?.focus();
	}

	function renderCell(cell: number): ReactNode {
		const speed = speedAt(shown, cell);
		const half = cell % DAY_CELLS;
		return (
			// biome-ignore lint/a11y/useSemanticElements: a table cell would not take the focus.
			<div
				key={cell}
				role="gridcell"
				data-cell={cell}
				data-speed={speed}
				tabIndex={cell === stop ? 0 : -1}
				onFocus={(): void => setStop(cell)}
				aria-current={cell === current ? "time" : undefined}
				aria-label={`${dayName(Math.floor(cell / DAY_CELLS), "long")} ${hourText(half)}, ${t(`settings.week.speed.${speed}`)}`}
				className={cn(
					"rounded-[3px] outline-none focus-visible:relative focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring",
					half % 2 === 0 && half > 0 && "ml-0.5",
					cell === current && "ring-[1.5px] ring-foreground",
				)}
			>
				<SpeedMark speed={speed} className="h-5.5 w-full" />
			</div>
		);
	}

	return (
		<div className="-mx-1.5 scrollbar-thin overflow-x-auto px-1.5 pt-0.5 pb-2">
			<div className={cn("min-w-140 transition-opacity", resting && "opacity-45")}>
				<div aria-hidden className="ml-14 grid grid-cols-8 pb-1.5 text-[12px] text-muted-foreground tabular-nums">
					{HOURS.map((hour) => (
						<span key={hour}>{String(hour).padStart(2, "0")}</span>
					))}
				</div>
				{/* biome-ignore lint/a11y/useSemanticElements: painted with the pointer, which a table has no way to say. */}
				<div
					role="grid"
					ref={gridRef}
					onPointerUp={end}
					onPointerDown={start}
					onPointerMove={move}
					onKeyDown={onKeyDown}
					onPointerCancel={(): void => setDrag(null)}
					aria-label={t("settings.week.title")}
					className="flex touch-none flex-col gap-1 select-none"
				>
					{DAYS.map((day) => {
						const first = day * DAY_CELLS;
						return (
							// biome-ignore lint/a11y/useSemanticElements: see the grid.
							// biome-ignore lint/a11y/useFocusableInteractive: its cells take the focus.
							<div key={day} role="row" className="flex items-center">
								{/* biome-ignore lint/a11y/useSemanticElements: see the grid. */}
								<div role="rowheader" tabIndex={-1} className="w-14 shrink-0 pr-1.5">
									<button
										type="button"
										title={t("settings.week.wholeDay", { day: dayName(day, "long") })}
										aria-label={t("settings.week.wholeDay", { day: dayName(day, "long") })}
										onKeyDown={(event): void => event.stopPropagation()}
										onClick={(): void => onPaint(paintWeek(week, first, first + DAY_CELLS - 1, brush))}
										className={cn(
											FOCUS_RING,
											"h-5.5 rounded-md px-1 text-[12.5px] font-medium text-foreground/80 capitalize transition-colors hover:bg-foreground/8 hover:text-foreground",
										)}
									>
										{dayName(day, "short")}
									</button>
								</div>
								<div className="grid flex-1 grid-cols-[repeat(48,minmax(0,1fr))] gap-px">
									{Array.from({ length: DAY_CELLS }, (_, half) => renderCell(first + half))}
								</div>
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
}
