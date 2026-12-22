import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { ditherAt, putCell, type Rgb } from "@/components/ui/dither/dither.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useRef, type ReactNode } from "react";

/** Empty places on the shelf: enough to read as a line-up, few enough to stay large in the side column. */
const SLOTS = 4;

/** Ink in an empty slot: the first place, next up, holds the most; each one after it a little less. */
function paintSlot(image: ImageData, strength: number, color: Rgb): void {
	const { width: cols, height: rows } = image;
	image.data.fill(0);
	for (let y = 0; y < rows; y++) {
		const down = 0.35 + 0.65 * (y / rows);
		for (let x = 0; x < cols; x++) {
			const swell = 0.82 + 0.18 * Math.sin(x * 0.42 + y * 0.18);
			if (strength * down * swell >= ditherAt(x, y)) putCell(image, x, y, color, 110);
		}
	}
}

function Slot({ place }: { place: number }): ReactNode {
	// Refs
	const strengthRef = useRef(0.5 - place * 0.1);

	// Hooks
	const { intl } = useIntl();
	const { hostRef, cols, cell } = useCells(2);
	const rows = Math.round(cols * 1.5);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 1,
		still: true,
		paint: (image, { canvas, rgb }) => paintSlot(image, strengthRef.current, rgb(getComputedStyle(canvas).color)),
	});

	return (
		<div ref={hostRef} className="relative aspect-[2/3] overflow-hidden rounded-[10px] text-primary ring-1 ring-border/70 ring-inset">
			<canvas ref={canvasRef} className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
			<span className="absolute inset-0 grid place-items-center font-heading text-[26px] leading-none font-semibold text-foreground/55 tabular-nums">
				{intl.formatNumber(place + 1)}
			</span>
		</div>
	);
}

/**
 * The empty Plan to Watch / Read as a shelf of numbered places in dithered ink, so the card shows what it will hold: series in your order.
 * Decorative; the words beside it say what is empty.
 *
 * @example
 * ```tsx
 * <PlanShelf />
 * ```
 */
export default function PlanShelf(): ReactNode {
	return (
		<div aria-hidden className="grid grid-cols-4 gap-2.5">
			{Array.from({ length: SLOTS }, (_, place) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the places are fixed and never move.
				<Slot key={place} place={place} />
			))}
		</div>
	);
}
