import { useTheme } from "@/components/providers/ThemeProvider.tsx";
import useResolvedDark from "@/components/ui/theme/useResolvedDark.ts";
import useDitherCanvas from "./useDitherCanvas.ts";
import { paintMist } from "./mist.ts";
import useCells from "./useCells.ts";

import type { ReactNode } from "react";

/**
 * Mist and still water in the palette's ink, in the same dither as the heroes, behind a whole page. It stays in the window while the page scrolls.
 *
 * Trap: put it first in a page that is `isolate`, or it goes behind the app's background. It is painted once and holds still: a canvas this large
 * that moved would cost every frame of the shelf over it. Decorative.
 *
 * @example
 * ```tsx
 * <PageShell className="isolate"><DitherMist />…</PageShell>
 * ```
 */
export default function DitherMist(): ReactNode {
	// Hooks
	const { theme } = useTheme();
	const dark = useResolvedDark(theme);
	const { hostRef, cols, rows, cell } = useCells(3);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 1,
		still: true,
		paint: (image, { canvas, rgb }) => paintMist(image, { ink: rgb(getComputedStyle(canvas).color), tone: dark ? 32 : 28 }),
	});

	return (
		<div aria-hidden className="pointer-events-none sticky top-0 -z-10 h-0">
			<div ref={hostRef} className="absolute -inset-x-10 -top-9 h-dvh overflow-hidden text-primary max-md:-inset-x-4 max-md:-top-3 2xl:-inset-x-14">
				<canvas ref={canvasRef} className="absolute top-0 left-0 [image-rendering:pixelated]" style={{ width: cols * cell, height: rows * cell }} />
			</div>
		</div>
	);
}
