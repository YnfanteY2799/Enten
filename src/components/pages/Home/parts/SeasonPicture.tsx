import { PARTICLE_COLORS, seasonFor, type ParticleKind } from "@/components/ui/cards/ink/utils/sky.ts";
import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { paintDrift } from "@/components/ui/dither/drift.ts";
import { useSidebarStore } from "@/stores/sidebarStore.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { useRef, type ReactNode } from "react";

import type { InkSeason } from "@/components/ui/cards/ink/utils/types.ts";

/** What each season lets fall on a card, and how many for every thousand cells. A card is small: glints on water would not be seen. */
const FALLS: Record<InkSeason, { kind: ParticleKind; share: number }> = {
	spring: { kind: "petal", share: 3.4 },
	summer: { kind: "firefly", share: 1.9 },
	autumn: { kind: "leaf", share: 2.4 },
	winter: { kind: "snow", share: 9 },
};

/** Cells under the card where the painter's water lies. It is not seen: petals just fall out of the picture. */
const BELOW = 4;

/**
 * The picture of a *Season* card: petals, fireflies, leaves or snow in dither over the cover, by the date and your hemisphere. Under reduced
 * motion they hang still.
 *
 * @example
 * ```tsx
 * <SeasonPicture index={0}><Cover item={item} className="aspect-2/3 w-full" /></SeasonPicture>
 * ```
 */
export default function SeasonPicture({ index, children }: { index: number; children: ReactNode }): ReactNode {
	// Refs
	/** No two cards start alike, and none starts empty. */
	const timeRef = useRef<number>(40 + index * 37);

	// Hooks
	const hemisphere = useSidebarStore((state) => state.hemisphere);
	const { hostRef, cols, rows, cell } = useCells(3);

	// Constants
	const { kind, share } = FALLS[seasonFor(new Date(), hemisphere)];
	const count = Math.max(4, Math.round((cols * rows * share) / 1000));

	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 12,
		paint: (image, { elapsed, rgb }) => {
			timeRef.current += elapsed;
			image.data.fill(0);
			paintDrift(image, {
				kind,
				count,
				time: timeRef.current,
				quietFrom: cols,
				// Over a picture the bright ones read best, in either theme.
				colors: PARTICLE_COLORS.dark[kind].map(rgb),
				surface: new Float32Array(cols).fill(rows + BELOW),
				stage: { left: 0, right: cols, top: 2, zero: rows + BELOW, deep: rows + BELOW * 2 },
			});
		},
	});

	return (
		<div ref={hostRef} className="relative overflow-hidden rounded-(--pic,18px) shadow-[0_14px_30px_-20px_rgb(0_0_0/0.55)] ring-1 ring-foreground/10">
			{children}
			{/* Snow on a white cover needs some shade. */}
			<span aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-b from-black/30 via-black/5 to-black/25" />
			<canvas
				ref={canvasRef}
				aria-hidden
				style={{ width: cols * cell, height: rows * cell }}
				className="pointer-events-none absolute top-0 left-0 [image-rendering:pixelated]"
			/>
		</div>
	);
}
