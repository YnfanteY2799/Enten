import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { paintStandTide } from "../../utils/standTide.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, useState, type ReactNode } from "react";
import CoverPile from "./CoverPile.tsx";

import type { LibraryItem } from "@/api/Library/index.ts";

/** One part of the water: what floats there, how high it stands, and the words under it. */
export type TideColumn = {
	key: string;
	/** What is told first: a count, a size. */
	figure: string;
	name: string;
	/** What a press does, for screen readers. */
	label: string;
	/** 0 to 1. */
	level: number;
	items: ReadonlyArray<LibraryItem>;
	/** Nothing is there, so there is nothing to press. */
	empty: boolean;
	on: boolean;
	onPress: () => void;
};

type TideChartProps = {
	/** What the parts are, for screen readers. */
	label: string;
	columns: ReadonlyArray<TideColumn>;
	/** The card under the pointer, and the part it is in: its cover comes to the front there. */
	pointed?: { item: LibraryItem; key: string } | null;
};

/** In CSS pixels: the words at the foot, the lowest and the highest water, and how far the water runs past the parts on the left. */
const FOOT = 92;
const LOW = 14;
const HIGH = 100;
const SHORE = 64;

/** How deep a cover lies in the water. */
const SUNK = 12;

/**
 * The library as one dithered water in parts: higher where there is more, with covers afloat, and the words on dry ground under it. Another view of
 * the hero takes the same water to its new heights.
 *
 * Trap: the covers ride on what the canvas drew. They are moved from its paint, so they stop with it off screen and hold still under reduced motion.
 *
 * @example
 * ```tsx
 * <TideChart label="Where your series stand" columns={columns} pointed={null} />
 * ```
 */
export default function TideChart({ label, columns, pointed = null }: TideChartProps): ReactNode {
	// Refs
	const timeRef = useRef(0);
	const foamRef = useRef<HTMLSpanElement>(null);
	const pilesRef = useRef<Array<HTMLSpanElement | null>>([]);
	/** What is drawn now, on its way to what is true. */
	const shownRef = useRef<{ levels: Array<number>; lit: Array<number> } | null>(null);

	// State
	const [over, setOver] = useState<string | null>(null);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells(3);

	// Constants
	const levels = columns.map(({ empty, level }) => (empty ? LOW / 2 : LOW + level * (HIGH - LOW)) / cell);
	const lit = columns.map(({ key, on }) => (on || key === pointed?.key ? 1 : key === over ? 0.6 : 0));

	// Dependant Hooks
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 14,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!foamRef.current) return;
			timeRef.current += elapsed;
			const last = shownRef.current;
			// It rises once from the pond, and later walks to a new count.
			const share = elapsed === 0 && last === null ? 1 : Math.min(1, elapsed * 4.5);
			const walk = (from: ReadonlyArray<number> | undefined, to: ReadonlyArray<number>): Array<number> =>
				to.map((goal, index) => (from?.[index] ?? 0) + (goal - (from?.[index] ?? 0)) * share);
			const shown = { levels: elapsed === 0 ? levels : walk(last?.levels, levels), lit: elapsed === 0 ? lit : walk(last?.lit, lit) };
			shownRef.current = shown;
			const tops = paintStandTide(image, {
				...shown,
				time: timeRef.current,
				left: SHORE / cell,
				right: cols - 24 / cell,
				shore: LOW / 2 / cell,
				foot: FOOT / cell,
				ink: rgb(getComputedStyle(canvas).color),
				foam: rgb(getComputedStyle(foamRef.current).color),
			});
			tops.forEach((top, index) => {
				const pile = pilesRef.current[index];
				if (pile) pile.style.transform = `translateY(${(top * cell - rows * cell + SUNK).toFixed(1)}px)`;
			});
		},
	});

	return (
		<div data-tide-chart className="relative h-full">
			<ul aria-label={label} className="m-0 flex h-full list-none p-0">
				{columns.map(({ key, figure, name, label: says, items, empty, on, onPress }, index) => (
					<li key={key} className="h-full min-w-0 flex-1">
						<button
							type="button"
							aria-pressed={on}
							data-tide={key}
							aria-label={says}
							disabled={empty}
							onClick={onPress}
							onPointerEnter={(): void => setOver(key)}
							onPointerLeave={(): void => setOver(null)}
							className={cn(FOCUS_RING, "group/stand relative block h-full w-full rounded-2xl text-center disabled:cursor-default")}
						>
							<span
								aria-hidden
								ref={(node): void => {
									pilesRef.current[index] = node;
								}}
								className="absolute inset-x-0 -bottom-6 flex justify-center"
							>
								<CoverPile items={items} front={pointed?.key === key ? pointed.item : null} />
							</span>
							<span
								aria-hidden
								className={cn(
									"absolute inset-x-0 bottom-0 z-20 flex h-15 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 transition-colors",
									on ? "bg-primary text-primary-foreground" : !empty && "group-hover/stand:bg-foreground/9",
								)}
							>
								<span
									className={cn(
										"max-w-full truncate font-heading font-bold tabular-nums",
										figure.length > 3 ? "text-[20px] leading-none" : "text-[29px] leading-none",
										empty && "text-foreground/60",
									)}
								>
									{figure}
								</span>
								<span title={name} className={cn("max-w-full truncate text-[13.5px] leading-tight font-semibold", empty && "font-medium text-foreground/72")}>
									{name}
								</span>
							</span>
						</button>
					</li>
				))}
			</ul>
			{/* Dry ground: the words never stand on the ink. */}
			<span
				aria-hidden
				className="pointer-events-none absolute -right-6 -bottom-6 z-15 bg-(--ink-surface) max-md:-right-4"
				style={{
					left: -SHORE,
					height: FOOT - 4,
					mask: `linear-gradient(to right, transparent, #000 ${SHORE}px), linear-gradient(#000 0 0)`,
					maskComposite: "intersect",
				}}
			/>
			{/* Over the covers, so that they lie in the water; under the words. To the card's edges. */}
			<div
				ref={hostRef}
				aria-hidden
				className="pointer-events-none absolute top-0 -right-6 -bottom-6 z-10 text-primary max-md:-right-4"
				style={{ left: -SHORE }}
			>
				<span ref={foamRef} hidden className="text-foreground" />
				<canvas ref={canvasRef} className="absolute bottom-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
			</div>
		</div>
	);
}
