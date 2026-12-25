import { paintPrint, printFor } from "@/components/pages/Downloads/utils/prints.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useRef, type ReactNode } from "react";

type PrintProps = {
	/** What the picture is for. The same key keeps the same one, here and on Downloads. */
	id: string;
	/** Size of a dot in pixels. A large picture takes larger ones, or its scene is lost in noise. */
	dot?: number;
	/** Size and shape. */
	className?: string;
};

/**
 * A download's dithered print, filling whatever holds it: the stub of a ticket, or the cover in Spotlight. `SeriesTile` is the small one of
 * a fixed size.
 *
 * Trap: decorative. The name stands beside it.
 *
 * @example
 * ```tsx
 * <Print id={printId(item)} dot={5} className="aspect-13/18 w-56 rounded-[20px]" />
 * ```
 */
export default function Print({ id, dot = 2, className }: PrintProps): ReactNode {
	// Refs
	const accentRef = useRef<HTMLSpanElement>(null);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells(dot);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 1,
		still: true,
		paint: (image, { canvas, rgb }) => {
			if (!accentRef.current) return;
			paintPrint(image, printFor(id), { ink: rgb(getComputedStyle(canvas).color), accent: rgb(getComputedStyle(accentRef.current).color) });
		},
	});

	return (
		<div ref={hostRef} aria-hidden className={cn("relative grid place-items-center overflow-hidden bg-card select-none", className)}>
			<canvas ref={canvasRef} className="text-foreground [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
			<span ref={accentRef} className="absolute inset-0 text-primary" />
		</div>
	);
}
