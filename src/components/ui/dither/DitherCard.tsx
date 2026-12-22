import { cn } from "@/utils/functions/helpers.ts";
import { paintLoading } from "./loading.ts";
import useDitherCanvas from "./useDitherCanvas.ts";
import useCells from "./useCells.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";

type DitherCardProps = {
	/** Its place in a row of placeholders: each starts its sweep a little later. */
	index?: number;
	/** Shown in the middle, like a place number. Decorative. */
	label?: ReactNode;
	/** Size and shape. A cover by default (2:3, rounded). */
	className?: string;
};

/**
 * A loading placeholder in dithered ink: a faint card with a denser band sweeping across it, for covers, cards or lines that are on their
 * way. Under reduced motion the band holds still.
 *
 * Trap: decorative (`aria-hidden`). Wrap a group of them in an element with `role="status"` and a name that says what is loading.
 *
 * @example
 * ```tsx
 * <div role="status" aria-label="Loading your plan" className="grid grid-cols-4 gap-2.5">
 *   {[0, 1, 2, 3].map((index) => <DitherCard key={index} index={index} />)}
 * </div>
 * ```
 */
export default function DitherCard({ index = 0, label, className }: DitherCardProps): ReactNode {
	// Refs
	const timeRef = useRef(0);

	// State
	const [height, setHeight] = useState<number>(0);

	// Hooks
	const { hostRef, cols, cell } = useCells(2);
	const rows = Math.max(1, Math.round(height / cell));
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 14,
		paint: (image, { canvas, elapsed, rgb }) => {
			timeRef.current += elapsed;
			paintLoading(image, { time: timeRef.current, color: rgb(getComputedStyle(canvas).color), phase: -index * 0.12 });
		},
	});

	// Effects
	// The rows follow the card's height, which its class sets (a cover, a line of text).
	useEffect(() => {
		const node = hostRef.current;
		if (!node) return;
		const observer = new ResizeObserver(([entry]) => setHeight(entry?.contentRect.height ?? 0));
		observer.observe(node);
		return (): void => observer.disconnect();
	}, [hostRef]);

	return (
		<div
			ref={hostRef}
			aria-hidden
			className={cn("relative aspect-2/3 w-full overflow-hidden rounded-xl text-primary ring-1 ring-border/60 ring-inset", className)}
		>
			<canvas ref={canvasRef} className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
			{label !== undefined && (
				<span className="absolute inset-0 grid place-items-center font-heading text-[26px] leading-none font-semibold text-foreground/55 tabular-nums">
					{label}
				</span>
			)}
		</div>
	);
}
