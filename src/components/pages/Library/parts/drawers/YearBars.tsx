import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { paintYears } from "../../utils/yearBars.ts";
import { useRef, type ReactNode } from "react";

type YearBarsProps = {
	/** How many series each year has, from the first year to the last. */
	counts: ReadonlyArray<number>;
	/** The years that are chosen, as places in `counts`, both in. */
	from: number;
	to: number;
	/** The one under the pointer. */
	over: number | null;
};

/**
 * The library by year as columns of dithered ink: the chosen years full, the others faint. Decorative: the choices around it say the same.
 *
 * @example
 * ```tsx
 * <YearBars counts={[1, 0, 4]} from={0} to={2} over={null} />
 * ```
 */
export default function YearBars({ counts, from, to, over }: YearBarsProps): ReactNode {
	// Refs
	const paperRef = useRef<HTMLSpanElement>(null);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells(2);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 1,
		still: true,
		paint: (image, { canvas, rgb }) => {
			if (!paperRef.current) return;
			paintYears(image, { counts, from, to, over, ink: rgb(getComputedStyle(canvas).color), paper: rgb(getComputedStyle(paperRef.current).color) });
		},
	});

	return (
		<div ref={hostRef} aria-hidden className="pointer-events-none absolute inset-0 text-primary">
			<span ref={paperRef} hidden className="text-foreground" />
			<canvas ref={canvasRef} className="absolute bottom-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
		</div>
	);
}
