import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { paintWash } from "../utils/answerLine.ts";
import { useRef, type ReactNode } from "react";

type AnswerWashProps = {
	/** Sources are out: the ink is fuller and runs faster. */
	live?: boolean;
	/** Any CSS colour for the ink. The accent by default. */
	color?: string;
};

/** Height of the band in dither cells of 2px: it ends in the card's top padding, above the title. */
const ROWS = 11;

/**
 * The dithered band along the top of a card on Search (`paintWash`): *How your sources answer* and *Wander by genre*. It is always moving,
 * slowly, and runs while sources are out. A new `color` fades in.
 *
 * @example
 * ```tsx
 * <SideCard backdrop={<AnswerWash live={view.asking} />} … />
 * ```
 */
export default function AnswerWash({ live = false, color }: AnswerWashProps): ReactNode {
	// Refs
	const timeRef = useRef(0);

	// Hooks
	const { hostRef, cols, cell } = useCells(2);
	const canvasRef = useDitherCanvas({
		cols,
		rows: ROWS,
		fps: 10,
		paint: (image, { canvas, elapsed, rgb }) => {
			timeRef.current += elapsed * (live ? 2.4 : 1);
			paintWash(image, { time: timeRef.current, color: rgb(getComputedStyle(canvas).color), strength: live ? 1 : 0.85 });
		},
	});

	return (
		<div ref={hostRef} aria-hidden className="relative w-full text-primary transition-colors duration-500" style={{ height: ROWS * cell, color }}>
			<canvas ref={canvasRef} className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: ROWS * cell }} />
		</div>
	);
}
