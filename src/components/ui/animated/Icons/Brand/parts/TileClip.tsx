import type { ReactNode } from "react";
import { TILE_RADIUS, VIEW_SIZE } from "../enten-icon-motion.ts";

/** Clips layers that move past the edge to the rounded tile (the same corner radius the paper's clip uses). */
const TILE_CLIP_STYLE = { borderRadius: `${(TILE_RADIUS / VIEW_SIZE) * 100}%` } as const;

export default function TileClip({ children }: { children: ReactNode }): ReactNode {
	return (
		<span className="pointer-events-none absolute inset-0 overflow-hidden" style={TILE_CLIP_STYLE}>
			{children}
		</span>
	);
}
