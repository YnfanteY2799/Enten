import useDitherCanvas from "@/components/ui/dither/useDitherCanvas.ts";
import { risen, surfaceAt } from "../../utils/waterLevel.ts";
import useCells from "@/components/ui/dither/useCells.ts";
import { paintTideInk } from "../../utils/tideInk.ts";
import WetFace, { type WaterProps } from "./WetFace.tsx";
import useLight from "../../utils/useLight.ts";
import useStir from "../../utils/useStir.ts";
import { useRef, type ReactNode } from "react";
import { useInView } from "motion/react";

import type { FaceProps } from "../ShelfFace.tsx";

/** Water in ordered dither, with the cover printed in it. */
export function InkTide({ item: { cover, seriesId }, level }: WaterProps): ReactNode {
	// Refs
	const nowRef = useRef({ time: 0, level });

	// Hooks
	const { hostRef, cols, rows, cell } = useCells<HTMLSpanElement>(2);
	const near = useInView(hostRef, { margin: "300px", once: true });
	const light = useLight(near ? cover : null, cols, rows);
	const stirOf = useStir(hostRef);
	const canvasRef = useDitherCanvas({
		cols,
		rows,
		fps: 12,
		paint: (image, { elapsed }) => {
			const now = nowRef.current;
			const { stir, pointer } = stirOf(elapsed);
			now.time += elapsed * (1 + stir * 0.6);
			now.level = risen(now.level, level, elapsed);
			paintTideInk(image, {
				light: light ?? null,
				time: now.time,
				top: surfaceAt(now.level, cols * cell, rows * cell) / cell,
				seed: seriesId % 97,
				stir,
				pointer: pointer / cell,
			});
		},
	});

	return (
		<span ref={hostRef} aria-hidden className="absolute inset-0 overflow-hidden">
			<canvas ref={canvasRef} style={{ width: cols * cell, height: rows * cell }} className="absolute top-0 left-0 [image-rendering:pixelated]" />
		</span>
	);
}

/** *Tide* 潮: the water rises as you watch, in ordered dither, and the cover is printed in it. */
export default function TideFace(props: FaceProps): ReactNode {
	return <WetFace {...props} Water={InkTide} />;
}
