import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Slider } from "@base-ui/react/slider";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { decadesOf, ticksOf } from "../../utils/years.ts";
import { cn } from "@/utils/functions/helpers.ts";
import YearBars from "./YearBars.tsx";

import type { ShelfFilter } from "../../utils/filter.ts";
import type { YearSpan } from "../../utils/years.ts";

type YearRangeProps = {
	/** The first and the last year of the library. */
	span: YearSpan;
	/** The years of the shelf with the other filters on. */
	years: ReadonlyArray<number>;
	value: ShelfFilter["years"];
	onChange: (years: ShelfFilter["years"]) => void;
};

/** The arrow keys save once they rest for this long, so holding one is one step back. */
const KEYS_MS = 350;

const QUICK = cn(FOCUS_RING, "h-8 rounded-full border px-3 text-[13px] font-medium transition-colors");

/**
 * The years to show: the decades the library has as one press each, and the library by year to press, drag over, or trim with two ends.
 *
 * Trap: it is saved when a drag ends. A filter for each year on the way would be a step back each. The count beside the years follows at once.
 * What was chosen stays drawn until the address has it: a key pressed in between would start from the old years.
 *
 * @example
 * ```tsx
 * <YearRange span={[1998, 2026]} years={[2001, 2023]} value={null} onChange={(years) => onChange({ years })} />
 * ```
 */
export default function YearRange({ span, years, value, onChange }: YearRangeProps): ReactNode {
	// Refs
	const timerRef = useRef<number | undefined>(undefined);

	// State
	const [drag, setDrag] = useState<YearSpan | null>(null);
	const [saved, setSaved] = useState<string>(String(value));
	if (saved !== String(value)) {
		setSaved(String(value));
		setDrag(null);
	}
	/** Where a drag over the columns began. */
	const [held, setHeld] = useState<number | null>(null);
	const [over, setOver] = useState<number | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const [first, last] = span;
	const total = last - first + 1;
	const counts = Array.from({ length: total }, (_, index) => years.filter((year) => year === first + index).length);
	const clamp = (year: number): number => Math.min(last, Math.max(first, year));
	const [from, to] = drag ?? (value ? ([clamp(value[0]), clamp(value[1])] as const) : span);
	const whole = drag === null && value === null;
	const count = whole ? years.length : years.filter((year) => year >= from && year <= to).length;
	/** Half a column: the ends stand under the middle of their year. */
	const inset = `${50 / total}%`;
	const quick = [
		...decadesOf(span, years).map(({ from: start, to: end, count: many }) => ({
			key: start,
			name: t("library.year.decade", { year: String(start) }),
			ends: [start, end] as const,
			many,
		})),
		...(total > 5 ? [{ key: 0, name: t("library.year.recent"), ends: [last - 4, last] as const, many: years.filter((year) => year > last - 5).length }] : []),
	];

	// Effects
	useEffect(() => (): void => window.clearTimeout(timerRef.current), []);

	// Functions
	function choose(next: ShelfFilter["years"]): void {
		window.clearTimeout(timerRef.current);
		// Nothing will change, so nothing would take the draft away.
		if (String(next) === String(value)) setDrag(null);
		else onChange(next);
	}

	function save([start, end]: YearSpan): void {
		choose(start <= first && end >= last ? null : [start, end]);
	}

	function yearAt(event: PointerEvent<HTMLElement>): number {
		const box = event.currentTarget.getBoundingClientRect();
		return clamp(first + Math.floor(((event.clientX - box.left) / box.width) * total));
	}

	function drop(): void {
		// The same year again takes it off.
		if (drag) {
			if (value && drag[0] === drag[1] && value[0] === drag[0] && value[1] === drag[1]) choose(null);
			else save(drag);
		}
		setHeld(null);
	}

	const told = over === null || held !== null ? null : first + over;

	return (
		<div className="relative">
			<div className="flex flex-wrap items-center gap-1.5">
				<button
					type="button"
					aria-pressed={whole}
					onClick={(): void => choose(null)}
					className={cn(
						QUICK,
						whole ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border/70 hover:border-foreground/40 hover:bg-foreground/5",
					)}
				>
					{t("library.year.any")}
				</button>
				{quick.map(({ key, name, ends, many }) => {
					const on = value !== null && value[0] === ends[0] && value[1] === ends[1];
					return (
						<button
							key={key}
							type="button"
							aria-pressed={on}
							data-years={ends.join("-")}
							onClick={(): void => choose(on ? null : ends)}
							className={cn(
								QUICK,
								on ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border/70 hover:border-foreground/40 hover:bg-foreground/5",
							)}
						>
							{name}
							<span className={cn("ms-1.5 text-[12px] tabular-nums", !on && "text-muted-foreground")}>{many}</span>
						</button>
					);
				})}
			</div>
			{/* On the line of the title. */}
			<p role="status" className="absolute right-0 bottom-full mb-2 font-heading text-[20px] leading-none font-bold tabular-nums">
				{from === to ? from : `${from} – ${to}`}
				<span className="ms-2.5 font-sans text-[13px] font-medium text-muted-foreground">{t("library.year.count", { count })}</span>
			</p>
			{/* The slider under it does the same with the keyboard. */}
			<div
				aria-hidden
				data-year-chart
				onPointerDown={(event): void => {
					event.currentTarget.setPointerCapture(event.pointerId);
					const year = yearAt(event);
					setHeld(year);
					setDrag([year, year]);
				}}
				onPointerMove={(event): void => {
					const year = yearAt(event);
					setOver(year - first);
					if (held !== null) setDrag([Math.min(held, year), Math.max(held, year)]);
				}}
				onPointerUp={drop}
				onPointerLeave={(): void => setOver(null)}
				onPointerCancel={(): void => {
					setDrag(null);
					setHeld(null);
				}}
				className="relative mt-8 h-24 cursor-pointer touch-none select-none"
			>
				<YearBars counts={counts} from={from - first} to={to - first} over={over} />
				{told !== null && over !== null && (
					<span
						style={{ left: `clamp(3.5rem, ${((over + 0.5) / total) * 100}%, calc(100% - 3.5rem))` }}
						className="pointer-events-none absolute bottom-full mb-1 -translate-x-1/2 rounded-full border border-border bg-popover px-2.5 py-0.5 text-[12.5px] whitespace-nowrap text-muted-foreground tabular-nums"
					>
						<b className="me-1.5 font-semibold text-foreground">{told}</b>
						{t("library.year.count", { count: counts[over] ?? 0 })}
					</span>
				)}
			</div>
			{total > 1 && (
				<Slider.Root
					min={first}
					max={last}
					value={[from, to]}
					thumbCollisionBehavior="none"
					aria-label={t("library.year.track")}
					style={{ marginInline: inset }}
					onValueChange={([start = first, end = last]): void => {
						window.clearTimeout(timerRef.current);
						setDrag([start, end]);
					}}
					onValueCommitted={([start = first, end = last], { reason }): void => {
						window.clearTimeout(timerRef.current);
						if (reason === "keyboard") timerRef.current = window.setTimeout(() => save([start, end]), KEYS_MS);
						else save([start, end]);
					}}
				>
					<Slider.Control className="flex h-7 cursor-pointer touch-none items-center">
						<Slider.Track className="relative h-1 w-full rounded-full bg-foreground/15">
							<Slider.Indicator className="rounded-full bg-primary" />
							{([0, 1] as const).map((end) => (
								<Slider.Thumb
									key={end}
									index={end}
									getAriaValueText={(_, year): string => String(year)}
									getAriaLabel={(): string => t(end === 0 ? "library.year.from" : "library.year.to")}
									className="size-5 rounded-full border-[3px] border-primary bg-background shadow-sm transition-[scale] outline-none hover:scale-115 has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-card motion-reduce:transition-none"
								/>
							))}
						</Slider.Track>
					</Slider.Control>
				</Slider.Root>
			)}
			<div aria-hidden style={{ marginInline: inset }} className="relative h-4 text-[12px] text-muted-foreground tabular-nums">
				{ticksOf(span).map((year) => (
					<span key={year} style={{ left: `${((year - first) / Math.max(1, total - 1)) * 100}%` }} className="absolute -translate-x-1/2">
						{year}
					</span>
				))}
			</div>
			<p className="mt-3 text-[12.5px] text-muted-foreground">{t("library.year.hint")}</p>
		</div>
	);
}
