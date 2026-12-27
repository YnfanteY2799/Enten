import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { paintStandTide } from "../../utils/standTide.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, useState, type ReactNode } from "react";
import CoverPile from "./CoverPile.tsx";

import type { Stand, StandGroup } from "../../utils/stand.ts";
import type { LibraryItem } from "@/api/Library/index.ts";

type StandChartProps = {
	groups: ReadonlyArray<StandGroup>;
	/** The one the shelf shows alone. */
	picked: Stand | null;
	/** The card under the pointer, and where it stands: its cover comes to the front there. */
	pointed: { item: LibraryItem; stand: Stand } | null;
	onPick: (stand: Stand) => void;
};

/** In CSS pixels: the words at the foot, the lowest and the highest water, and how far the water runs past the parts on the left. */
const FOOT = 60;
const LOW = 20;
const HIGH = 104;
const SHORE = 96;

/** How deep a cover lies in the water. */
const SUNK = 12;

/**
 * Where the series stand, as one dithered water: five parts, higher where there are more, with the last touched covers afloat on each. A press on
 * a part leaves only its series on the shelf.
 *
 * Trap: the covers ride on what the canvas drew. They are moved from its paint, so they stop with it off screen and hold still under reduced motion.
 *
 * @example
 * ```tsx
 * <StandChart groups={standGroups(items)} picked={null} pointed={null} onPick={toggle} />
 * ```
 */
export default function StandChart({ groups, picked, pointed, onPick }: StandChartProps): ReactNode {
	// Refs
	const timeRef = useRef(0);
	const foamRef = useRef<HTMLSpanElement>(null);
	const pilesRef = useRef<Array<HTMLSpanElement | null>>([]);
	/** What is drawn now, on its way to what is true. */
	const shownRef = useRef<{ levels: Array<number>; lit: Array<number> } | null>(null);

	// State
	const [over, setOver] = useState<Stand | null>(null);

	// Hooks
	const t = useT();
	const { hostRef, cols, rows, cell } = useCells(3);

	// Constants
	const most = Math.max(1, ...groups.map(({ items }) => items.length));
	const levels = groups.map(({ items }) => (items.length === 0 ? LOW / 2 : LOW + (items.length / most) * (HIGH - LOW)) / cell);
	const lit = groups.map(({ stand }) => (stand === picked || stand === pointed?.stand ? 1 : stand === over ? 0.6 : 0));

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
		<div data-stand-chart className="relative h-full">
			<ul aria-label={t("library.stand.label")} className="m-0 flex h-full list-none p-0">
				{groups.map(({ stand, items }, index) => {
					const count = items.length;
					const on = stand === picked;
					const name = t(`library.stand.${stand}`);
					return (
						<li key={stand} className="h-full min-w-0 flex-1">
							<button
								type="button"
								aria-pressed={on}
								data-stand={stand}
								disabled={count === 0}
								onClick={(): void => onPick(stand)}
								onPointerEnter={(): void => setOver(stand)}
								onPointerLeave={(): void => setOver(null)}
								aria-label={t("library.stand.show", { name, count })}
								className={cn(FOCUS_RING, "group/stand relative block h-full w-full rounded-2xl text-center disabled:cursor-default")}
							>
								<span
									aria-hidden
									ref={(node): void => {
										pilesRef.current[index] = node;
									}}
									className="absolute inset-x-0 -bottom-6 flex justify-center"
								>
									<CoverPile items={items} front={pointed?.stand === stand ? pointed.item : null} />
								</span>
								<span aria-hidden className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center">
									<span
										className={cn(
											"rounded-full px-2.5 font-heading text-[24px] leading-[1.25] font-bold tabular-nums transition-colors",
											count === 0 && "text-muted-foreground",
										)}
									>
										{count}
									</span>
									<span
										className={cn(
											"max-w-full truncate rounded-full px-1.5 py-0.5 text-[12.5px] leading-tight font-medium transition-colors",
											on ? "bg-primary font-semibold text-primary-foreground" : "text-foreground/85 group-hover/stand:text-foreground",
										)}
									>
										{name}
									</span>
								</span>
							</button>
						</li>
					);
				})}
			</ul>
			{/* The ink fades out behind the words. */}
			<span
				aria-hidden
				className="pointer-events-none absolute -right-6 -bottom-6 z-15 h-22 bg-linear-to-t from-(--ink-surface) from-55% to-transparent max-md:-right-4"
				style={{ left: -SHORE, mask: "linear-gradient(to right, transparent, #000 25%)" }}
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
