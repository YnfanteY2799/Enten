import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { paintSeal, sealSeed } from "../utils/seal.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { SourceTone } from "../utils/index.ts";
import type { ReactNode } from "react";

type SourceSealProps = {
	id: string;
	/** Two letters, from `sourceMonogram`. */
	label: string;
	tone: SourceTone;
	/** Share of its checks it answered, 0 to 1; `null` before its first check. */
	answered: number | null;
	/** `md` in the Installed list; `sm` in a dialog's list. */
	size?: "md" | "sm";
};

/** Cells across, and the type to match; at 2px a cell the seals are 44px and 32px. */
const SIZES = {
	md: { cells: 22, box: "size-11", letters: "text-[17px]" },
	sm: { cells: 16, box: "size-8", letters: "text-[14px]" },
} as const;
const CELL = 2;

/** The stamp's ink and its letters: the letters use the AA-checked reading colours, the frame a brighter ink. */
const INK: Record<SourceTone, string> = { ok: "text-primary", slow: "text-amber-500", failing: "text-red-500", off: "text-foreground/60" };
const LETTERS: Record<SourceTone, string> = {
	ok: "text-primary",
	slow: "text-amber-800 dark:text-amber-400",
	failing: "text-red-700 dark:text-red-400",
	off: "text-muted-foreground",
};

/**
 * A source's two letters in a seal of dithered ink that wears as it stops answering (`paintSeal`). Each seal sits at its own slight
 * tilt, as if stamped by hand.
 *
 * Trap: decorative (`aria-hidden`); the name beside it says who it is.
 *
 * @example
 * ```tsx
 * <SourceSeal id="nyaa" label="Ny" tone="ok" answered={0.96} />
 * ```
 */
export default function SourceSeal({ id, label, tone, answered, size = "md" }: SourceSealProps): ReactNode {
	// Constants
	const seed = sealSeed(id);
	const { cells, box, letters } = SIZES[size];
	const tilt = ((seed % 7) - 3) * 0.7;

	// Hooks
	const canvasRef = useDitherCanvas({
		cols: cells,
		rows: cells,
		fps: 1,
		still: true,
		paint: (image, { canvas, rgb }) => {
			paintSeal(image, { ink: rgb(getComputedStyle(canvas).color), answered, resting: tone === "off", seed, small: size === "sm" });
		},
	});

	return (
		<span aria-hidden className={cn("relative grid shrink-0 place-items-center", box)} style={{ transform: `rotate(${tilt}deg)` }}>
			<canvas ref={canvasRef} className={cn("absolute inset-0 [image-rendering:pixelated]", INK[tone])} style={{ width: cells * CELL, height: cells * CELL }} />
			<span className={cn("relative font-heading leading-none font-bold", letters, LETTERS[tone])}>{label}</span>
		</span>
	);
}
