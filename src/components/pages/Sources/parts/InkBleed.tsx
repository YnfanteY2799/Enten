import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { ditherAt, putCell } from "@/components/ui/dither/dither.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

type InkBleedProps = {
	/** `slow` bleeds amber, `failing` red. */
	tone: "slow" | "failing";
};

/** How far into the row the ink reaches, as a share of its width. */
const REACH = 0.42;

/**
 * Ink bled in from a row's left edge, in ordered dither: the list's way of saying *this one needs a look* before a word is read.
 *
 * Trap: it covers its row (`absolute inset-0`), so the row needs `relative` and its content a stacking context above it. Decorative.
 *
 * @example
 * ```tsx
 * <li className="relative">
 *   <InkBleed tone="failing" />
 *   <div className="relative">…</div>
 * </li>
 * ```
 */
export default function InkBleed({ tone }: InkBleedProps): ReactNode {
	// Hooks
	const { hostRef, cols, rows, cell } = useCells(2);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 1,
		still: true,
		paint: (image, { canvas, rgb }) => {
			const ink = rgb(getComputedStyle(canvas).color);
			const reach = Math.max(1, cols * REACH);
			image.data.fill(0);
			for (let x = 0; x < Math.min(cols, Math.ceil(reach)); x++) {
				const strength = 0.62 * (1 - x / reach) ** 1.6;
				for (let y = 0; y < rows; y++) if (ditherAt(x, y) < strength) putCell(image, x, y, ink, 255);
			}
		},
	});

	return (
		<div ref={hostRef} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
			<canvas
				ref={canvasRef}
				className={cn(
					"absolute top-0 left-0 [image-rendering:pixelated]",
					tone === "failing" ? "text-red-500 opacity-[0.13] dark:opacity-[0.2]" : "text-amber-500 opacity-[0.14] dark:opacity-[0.18]",
				)}
				style={{ width: cols * cell, height: rows * cell }}
			/>
		</div>
	);
}
