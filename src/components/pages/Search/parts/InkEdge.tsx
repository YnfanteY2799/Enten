import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { paintShore } from "../utils/answerLine.ts";
import { useRef, type ReactNode } from "react";

/** Its height, in dither cells of 2px. */
const ROWS = 12;

/**
 * The upper edge of a panel of ink, in slow waves of dots (`paintShore`). It takes the text colour, so a panel under it in the same colour
 * goes on from it without a seam.
 *
 * @example
 * ```tsx
 * <div style={{ color: ink }}><InkEdge /><div className="bg-current">…</div></div>
 * ```
 */
export default function InkEdge(): ReactNode {
	// Refs
	const timeRef = useRef<number>(0);

	// Hooks
	const { hostRef, cols, cell } = useCells(2);
	// One column more than fits whole: the panel cuts what is over, and no gap is left at its side.
	const canvasRef = useDitherCanvas({
		cols: cols + 1,
		rows: ROWS,
		fps: 12,
		paint: (image, { canvas, elapsed, rgb }) => {
			timeRef.current += elapsed;
			paintShore(image, { time: timeRef.current, color: rgb(getComputedStyle(canvas).color) });
		},
	});

	return (
		<div ref={hostRef} aria-hidden className="relative w-full shrink-0" style={{ height: ROWS * cell }}>
			<canvas
				ref={canvasRef}
				className="absolute top-0 left-0 max-w-none [image-rendering:pixelated]"
				style={{ width: (cols + 1) * cell, height: ROWS * cell }}
			/>
		</div>
	);
}
