import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { ditherAt, putCell } from "@/components/ui/dither/dither.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import useInkKey from "../../utils/useInkKey.ts";
import useLight from "../../utils/useLight.ts";
import ShelfPicture from "../ShelfPicture.tsx";
import { useInView } from "motion/react";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { ReactNode } from "react";

/**
 * A cover printed in the mode's ink on the paper of the page. On paper the dark parts take the ink, at night the light ones do. The cover
 * itself when its pixels cannot be read.
 *
 * @example
 * ```tsx
 * <InkCover item={item} />
 * ```
 */
export default function InkCover({ item }: { item: LibraryItem }): ReactNode {
	// Hooks
	const { hostRef, cols, rows, cell } = useCells<HTMLSpanElement>(2);
	const near = useInView(hostRef, { margin: "300px", once: true });
	const light = useLight(near ? item.cover : null, cols, rows);
	const dark = useInkKey().startsWith("dark");
	const canvasRef = useDitherCanvas({
		cols: light ? cols : 0,
		rows: light ? rows : 0,
		fps: 1,
		still: true,
		paint: (image, { canvas, rgb }) => {
			const ink = rgb(getComputedStyle(canvas).color);
			image.data.fill(0);
			if (!light) return;
			for (let y = 0; y < rows; y++) {
				for (let x = 0; x < cols; x++) {
					const value = (light[y * cols + x] ?? 0) / 255;
					if ((dark ? value : 1 - value) > ditherAt(x, y)) putCell(image, x, y, ink, 255);
				}
			}
		},
	});

	return (
		<span ref={hostRef} aria-hidden className="absolute inset-0 block bg-background">
			{light === null || item.cover === null ? (
				<ShelfPicture item={item} className="size-full" />
			) : (
				<canvas
					ref={canvasRef}
					style={{ width: cols * cell, height: rows * cell }}
					className="absolute top-0 left-0 text-primary [image-rendering:pixelated]"
				/>
			)}
		</span>
	);
}
