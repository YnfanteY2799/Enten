import { paintFrame } from "./loading.ts";
import useDitherCanvas from "./useDitherCanvas.ts";
import useCells from "./useCells.ts";
import { useRef, type ReactNode } from "react";

type DitherFrameProps = {
	/** Something in the card is loading: ink runs round the border. Otherwise it only swells, slowly. */
	running: boolean;
	/** The card's corner radius in CSS pixels, so the border follows it. */
	radius: number;
};

/**
 * A card's border in dithered ink, laid over its edge: dots that swell slowly at rest, a run of ink going round while what it holds loads
 * (`paintFrame`). Under reduced motion both hold still, and the run still says it is loading.
 *
 * Trap: it covers the card (`absolute inset-0`), so the card needs `relative` and no border of its own. Decorative.
 *
 * @example
 * ```tsx
 * <section className="relative rounded-[22px]">
 *   <DitherFrame running={isFetching} radius={22} />
 * </section>
 * ```
 */
export default function DitherFrame({ running, radius }: DitherFrameProps): ReactNode {
	// Refs
	const timeRef = useRef(0);
	const paperRef = useRef<HTMLSpanElement>(null);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells(2);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: running ? 15 : 10,
		paint: (image, { canvas, elapsed, rgb }) => {
			if (!paperRef.current) return;
			timeRef.current += elapsed;
			paintFrame(image, {
				time: timeRef.current,
				paper: rgb(getComputedStyle(paperRef.current).color),
				ink: rgb(getComputedStyle(canvas).color),
				radius: radius / cell,
				running,
			});
		},
	});

	return (
		<div ref={hostRef} aria-hidden className="pointer-events-none absolute inset-0 text-primary">
			<span ref={paperRef} hidden className="text-foreground" />
			<canvas ref={canvasRef} className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
		</div>
	);
}
