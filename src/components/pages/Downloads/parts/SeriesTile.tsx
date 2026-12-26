import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { paintPrint, printFor } from "../utils/prints.ts";
import { useRef, type ReactNode } from "react";

type SeriesTileProps = {
	/** What the picture is for. The same key keeps the same one. */
	id: string;
	/** `wide` is the low one for a row under a series heading. */
	size?: "wide" | "md" | "lg";
};

/** Dither cells of 2px each. */
const CELLS: Record<NonNullable<SeriesTileProps["size"]>, { cols: number; rows: number }> = {
	wide: { cols: 26, rows: 18 },
	md: { cols: 26, rows: 36 },
	lg: { cols: 36, rows: 50 },
};

/**
 * Stands where the cover goes: a small dithered print, picked at random for each download.
 *
 * Trap: a print and not a cover, also once the files are in the library: the list of downloads does not say which series a row is of.
 *
 * @example
 * ```tsx
 * <SeriesTile id={`torrent-${torrent.id}`} />
 * ```
 */
export default function SeriesTile({ id, size = "md" }: SeriesTileProps): ReactNode {
	// Refs
	const accentRef = useRef<HTMLSpanElement>(null);

	// Constants
	const { cols, rows } = CELLS[size];

	// Hooks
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
		<span
			aria-hidden
			className="relative block shrink-0 overflow-hidden rounded-lg bg-card ring-1 ring-foreground/12 select-none"
			style={{ width: cols * 2, height: rows * 2 }}
		>
			<canvas ref={canvasRef} className="absolute inset-0 size-full text-foreground [image-rendering:pixelated]" />
			<span ref={accentRef} className="absolute inset-0 text-primary" />
		</span>
	);
}
