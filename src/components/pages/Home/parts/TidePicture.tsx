import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { paintTide } from "../utils/tide.ts";
import { useRef, type ReactNode } from "react";

import type { HomeBlockItem } from "@/api/Home/index.ts";

type TidePictureProps = {
	item: HomeBlockItem;
	/** Its place in the section, so no two swell together. */
	index: number;
	children: ReactNode;
};

/** For what has no progress: enough to see that it is water. */
const LOW = 0.12;

/**
 * The picture of a *Tide* card: ink in the cover's colour stands on it as high as you are far, and swells. Nothing started is a low tide.
 *
 * Trap: decorative. The caption says how much is left.
 *
 * @example
 * ```tsx
 * <TidePicture item={item} index={0}><Cover item={item} className="aspect-2/3 w-full" /></TidePicture>
 * ```
 */
export default function TidePicture({ item, index, children }: TidePictureProps): ReactNode {
	// Refs
	const timeRef = useRef(0);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells(3);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 12,
		paint: (image, { canvas, elapsed, rgb }) => {
			timeRef.current += elapsed;
			const ink = rgb(getComputedStyle(canvas).color);
			paintTide(image, { time: timeRef.current, level: Math.max(LOW, item.progress ?? 0), ink, phase: index * 1.7 });
		},
	});

	return (
		<div ref={hostRef} className="relative overflow-hidden rounded-(--pic,18px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/10">
			{children}
			<canvas
				ref={canvasRef}
				aria-hidden
				style={{ color: `color-mix(in oklab, ${item.color ?? "var(--primary)"} 72%, black)`, width: cols * cell, height: rows * cell }}
				className="pointer-events-none absolute bottom-0 left-0 [image-rendering:pixelated]"
			/>
		</div>
	);
}
