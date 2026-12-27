import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { columnsOf, paintStage, PICTURE, STAGE } from "../../utils/stage.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import useCells from "@/components/ui/dither/useCells.ts";
import useInkKey from "../../utils/useInkKey.ts";
import useLight from "../../utils/useLight.ts";
import { useMemo, useRef, useState, type ReactNode } from "react";

import type { LibraryItem } from "@/api/Library/index.ts";

/** Where the picture is cut, as in the picture itself: 0 is its top. */
const FOCUS = 0.3;
/** Seconds one picture takes to come through the other. */
const MIX_SECONDS = 0.6;

/**
 * What is behind the stage (D-80): the picture of a series printed in the mode's ink, in its own colours on the right, and upside down in the
 * water, where every series stands as tall as it is far along.
 *
 * Trap: decorative. What it shows is said in words beside it.
 *
 * @example
 * ```tsx
 * <StagePicture items={items} shown={item} />
 * ```
 */
export default function StagePicture({ items, shown }: { items: ReadonlyArray<LibraryItem>; shown: LibraryItem | undefined }): ReactNode {
	// Refs
	const timeRef = useRef<number>(0);
	/** The print on show, the one before it, and how far it has come. */
	const mixRef = useRef<{ light: Uint8Array | null; before: Uint8Array | null; mix: number }>({ light: null, before: null, mix: 1 });

	// State
	const [broken, setBroken] = useState<string | null>(null);

	// Hooks
	const { hostRef, cols, rows, cell } = useCells(STAGE.cell);
	const dark = useInkKey().startsWith("dark");
	const reduce = Boolean(useReducedMotion());

	// Constants
	const src = shown?.banner ?? shown?.cover ?? null;
	const wide = Math.ceil(cols * PICTURE);

	// Memoized Constants
	const columns = useMemo(() => columnsOf(items, shown?.seriesId ?? null, cols), [items, shown?.seriesId, cols]);

	// Dependant Hooks
	const light = useLight(src, wide, STAGE.water, FOCUS) ?? null;
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 8,
		paint: (image, { canvas, elapsed, rgb }) => {
			const state = mixRef.current;
			timeRef.current += elapsed;
			if (state.light !== light) mixRef.current = { light, before: state.light?.length === light?.length ? state.light : null, mix: reduce ? 1 : 0 };
			else state.mix = Math.min(1, state.mix + elapsed / MIX_SECONDS);
			const style = getComputedStyle(canvas);
			paintStage(image, {
				...mixRef.current,
				wide,
				dark,
				columns,
				time: timeRef.current,
				ink: rgb(style.color),
				front: rgb(style.getPropertyValue("--foreground")),
			});
		},
	});

	return (
		<div ref={hostRef} aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
			<AnimatePresence initial={false}>
				{src !== null && src !== broken && (
					<m.img
						key={src}
						src={src}
						alt=""
						draggable={false}
						exit={{ opacity: 0 }}
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						referrerPolicy="no-referrer"
						onError={(): void => setBroken(src)}
						transition={{ duration: reduce ? 0 : 0.5, ease: MOTION_EASE_OUT }}
						className="lib-art absolute top-0 right-0 h-82.5 w-[66%] object-cover object-[50%_30%]"
					/>
				)}
			</AnimatePresence>
			<canvas ref={canvasRef} style={{ width: cols * cell, height: rows * cell }} className="absolute top-0 left-0 text-primary [image-rendering:pixelated]" />
		</div>
	);
}
