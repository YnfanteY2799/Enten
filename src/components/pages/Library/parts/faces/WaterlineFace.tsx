import useWater from "../../utils/useWater.ts";
import { useRef, type ReactNode } from "react";
import WetFace, { type WaterProps } from "./WetFace.tsx";

import type { FaceProps } from "../ShelfFace.tsx";

/** Clear water: the cover bent by the waves, with light from above and bubbles. */
export function Sea({ item: { cover, seriesId }, level }: WaterProps): ReactNode {
	// Refs
	const canvasRef = useRef<HTMLCanvasElement>(null);

	// Hooks
	useWater(canvasRef, { cover, level, seed: seriesId });

	return <canvas ref={canvasRef} aria-hidden className="lib-sea" />;
}

/** *Waterline* 水: the water rises as you watch. It always moves (D-80). */
export default function WaterlineFace(props: FaceProps): ReactNode {
	return <WetFace {...props} Water={Sea} />;
}
