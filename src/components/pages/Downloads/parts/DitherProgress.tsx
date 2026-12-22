import { paintInkLine, type InkMotion } from "../utils/ditherLine.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { cn } from "@/utils/functions/helpers.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { useRef, type ReactNode } from "react";

type DitherProgressProps = {
	/** 0 to 1. `null` while nobody knows the size yet. */
	fraction: number | null;
	motion: InkMotion;
	label: string;
	/** Height in dither cells of 2px. @default 8 */
	rows?: number;
	/** A text color for the ink, a margin. */
	className?: string;
};

/**
 * Progress as a line of dithered ink, in the same print as the river in the hero. It is as wide as its parent.
 *
 * Trap: only a line that moves keeps a loop running. The others are painted once per render, so a long queue costs nothing.
 *
 * @example
 * ```tsx
 * <DitherProgress motion="flow" fraction={0.67} label="Dandadan · E19" className="text-primary" />
 * ```
 */
export default function DitherProgress({ fraction, motion, label, rows = 8, className }: DitherProgressProps): ReactNode {
	// Refs
	const paperRef = useRef<HTMLSpanElement>(null);
	const inkRef = useRef({ time: 0, shown: -1 });

	// Hooks
	const { hostRef, cols, cell } = useCells(2);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 14,
		still: motion === "still",
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!paperRef.current) return;
			const state = inkRef.current;
			const goal = fraction ?? 0;
			state.time += elapsed;
			// The numbers jump once a second. The ink walks there instead.
			state.shown = state.shown < 0 || elapsed === 0 ? goal : state.shown + (goal - state.shown) * Math.min(1, elapsed * 3);
			paintInkLine(image, {
				motion,
				time: state.time,
				fraction: goal >= 1 ? 1 : state.shown,
				ink: rgb(getComputedStyle(canvas).color),
				paper: rgb(getComputedStyle(paperRef.current).color),
			});
		},
	});

	return (
		<div
			ref={hostRef}
			role="progressbar"
			aria-label={label}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={fraction === null ? undefined : Math.floor(fraction * 100)}
			className={cn("relative w-full overflow-hidden", className)}
			style={{ height: rows * cell }}
		>
			<span ref={paperRef} hidden className="text-foreground" />
			<canvas ref={canvasRef} aria-hidden className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
		</div>
	);
}
