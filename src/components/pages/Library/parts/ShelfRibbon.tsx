import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import useCells from "@/components/ui/dither/useCells.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { SMALL_TEXT_WASH } from "@/components/ui/cards/ink/utils/textWash.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { paintRibbon } from "../utils/ribbon.ts";
import { shelfProgress } from "../utils/shelf.ts";
import { placeText } from "../utils/words.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

const ROWS = 26;

/**
 * How far along every series is, as one shore of dithered ink: finished on the left, unopened on the right. The same size for three
 * series or three hundred. Pointing at it names the series.
 *
 * Trap: decorative for screen readers. The sentence over it and the shelf under it say the same.
 *
 * @example
 * ```tsx
 * <ShelfRibbon items={items} />
 * ```
 */
export default function ShelfRibbon({ items }: { items: ReadonlyArray<LibraryItem> }): ReactNode {
	// Refs
	const timeRef = useRef<number>(0);
	const markRef = useRef<HTMLSpanElement>(null);

	// State
	const [focus, setFocus] = useState<number | null>(null);

	// Hooks
	const t = useT();
	const { hostRef, cols, cell } = useCells(3);

	// Memoized Constants
	const shore = useMemo(
		() =>
			items
				.map((item) => ({ item, height: item.status === "completed" ? 1 : (shelfProgress(item) ?? 0) }))
				.sort((a, b) => b.height - a.height || a.item.title.localeCompare(b.item.title)),
		[items],
	);
	const heights = useMemo(() => shore.map(({ height }) => height), [shore]);

	// Dependant Hooks
	const canvasRef = useDitherCanvas({
		cols,
		rows: ROWS,
		fps: 12,
		paint: (image, { canvas, elapsed, rgb }) => {
			timeRef.current += elapsed;
			paintRibbon(image, {
				heights,
				focus,
				time: timeRef.current,
				ink: rgb(getComputedStyle(canvas).color),
				mark: rgb(getComputedStyle(markRef.current ?? canvas).color),
			});
		},
	});

	// Constants
	const pointed = focus === null ? undefined : shore[focus]?.item;

	// Functions
	function onPointer(event: PointerEvent<HTMLDivElement>): void {
		const box = event.currentTarget.getBoundingClientRect();
		const share = (event.clientX - box.left) / Math.max(1, box.width);
		setFocus(Math.min(shore.length - 1, Math.max(0, Math.floor(share * shore.length))));
	}

	return (
		<div aria-hidden data-shelf-ribbon className="min-w-0">
			<p className="mb-2 flex justify-between gap-4 text-[13px] text-foreground/80">
				<span className={cn(SMALL_TEXT_WASH, "min-w-0")}>
					{pointed ? <b className="line-clamp-1 font-semibold text-foreground">{pointed.title}</b> : t("library.ribbon.finished")}
				</span>
				<span className={cn(SMALL_TEXT_WASH, "shrink-0 tabular-nums")}>{pointed ? placeText(pointed, t) : t("library.ribbon.unopened")}</span>
			</p>
			<div
				ref={hostRef}
				onPointerMove={onPointer}
				onPointerLeave={(): void => setFocus(null)}
				className="relative w-full touch-pan-y text-primary"
				style={{ height: ROWS * cell }}
			>
				<span ref={markRef} hidden className="text-foreground" />
				<canvas ref={canvasRef} className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: ROWS * cell }} />
			</div>
		</div>
	);
}
