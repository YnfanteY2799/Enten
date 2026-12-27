import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

import type { ShelfFilter } from "../../utils/filter.ts";

type Span = readonly [from: number, to: number];

type YearChartProps = {
	/** The first and the last year of the library. */
	span: Span;
	/** The years of the shelf with the other filters on. */
	years: ReadonlyArray<number>;
	value: ShelfFilter["years"];
	onChange: (years: ShelfFilter["years"]) => void;
};

/**
 * The library by year. Drag over it, or type two years.
 *
 * Trap: it is saved when the drag ends. A filter for each year on the way would be a step back each.
 *
 * @example
 * ```tsx
 * <YearChart span={[1998, 2026]} years={[2001, 2023]} value={null} onChange={(years) => onChange({ years })} />
 * ```
 */
export default function YearChart({ span, years, value, onChange }: YearChartProps): ReactNode {
	// State
	const [held, setHeld] = useState<number | null>(null);
	const [drag, setDrag] = useState<Span | null>(null);
	const [draft, setDraft] = useState<{ end: 0 | 1; text: string } | null>(null);

	// Hooks
	const t = useT();

	// Constants
	const [first, last] = span;
	const counts = Array.from({ length: last - first + 1 }, (_, index) => years.filter((year) => year === first + index).length);
	const most = Math.max(1, ...counts);
	const [from, to] = drag ?? value ?? span;

	// Functions
	function yearAt(event: PointerEvent<HTMLElement>): number {
		const box = event.currentTarget.getBoundingClientRect();
		const place = Math.floor(((event.clientX - box.left) / box.width) * counts.length);
		return first + Math.min(counts.length - 1, Math.max(0, place));
	}

	function reach(event: PointerEvent<HTMLElement>, start: number): void {
		const year = yearAt(event);
		setDrag([Math.min(start, year), Math.max(start, year)]);
	}

	function drop(): void {
		if (drag) onChange(drag[0] === first && drag[1] === last ? null : drag);
		setDrag(null);
		setHeld(null);
	}

	function save(): void {
		if (draft === null) return;
		const { end, text } = draft;
		setDraft(null);
		const year = Number(text);
		if (!/^\d{4}$/.test(text.trim()) || year === (end === 0 ? from : to)) return;
		const next = end === 0 ? [year, to] : [from, year];
		const ends: Span = [Math.min(...next), Math.max(...next)];
		onChange(ends[0] <= first && ends[1] >= last ? null : ends);
	}

	function renderEnd(end: 0 | 1): ReactNode {
		return (
			<input
				type="text"
				maxLength={4}
				onBlur={save}
				inputMode="numeric"
				aria-label={t(end === 0 ? "library.year.from" : "library.year.to")}
				value={draft?.end === end ? draft.text : String(end === 0 ? from : to)}
				onChange={(event): void => setDraft({ end, text: event.target.value })}
				onKeyDown={(event: KeyboardEvent): void => {
					if (event.key === "Enter") save();
				}}
				className={cn(FOCUS_RING, "h-8 w-17.5 rounded-full border border-border/70 bg-transparent text-center text-[13.5px] tabular-nums")}
			/>
		);
	}

	return (
		<div>
			{/* The two fields under it do the same with the keyboard. */}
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
					if (held !== null) reach(event, held);
				}}
				onPointerUp={drop}
				onPointerCancel={(): void => {
					setDrag(null);
					setHeld(null);
				}}
				className="flex h-22 cursor-ew-resize touch-none items-end gap-[3px] border-b border-border select-none"
			>
				{counts.map((count, index) => {
					const year = first + index;
					return (
						<span key={year} title={`${year}: ${count}`} className="flex h-full min-w-0 flex-1 items-end">
							<span
								style={{ height: `max(2px, ${(count / most) * 100}%)` }}
								className={cn("lib-dither block w-full transition-opacity", year >= from && year <= to ? "opacity-100" : "opacity-30")}
							/>
						</span>
					);
				})}
			</div>
			<div className="mt-2.25 flex justify-between">
				{renderEnd(0)}
				{renderEnd(1)}
			</div>
		</div>
	);
}
