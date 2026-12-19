import type { Brush } from "./brush.ts";

export type Vec = readonly [number, number];

export type PaintingId = "autumn-leaves" | "plum-blossoms" | "mount-fuji" | "cypress-trees";

/**
 * One pass of the painter. `at` is when it starts on the 0..1 draw clock; it sweeps from `from` to `to` over `span`.
 */
export type PaintLayer = {
	name: string;
	at: number;
	span: number;
	from: Vec;
	to: Vec;
	/** Plain draw, or a generator that yields between slices so a heavy layer never blocks a frame. */
	draw: (brush: Brush) => void | Generator<void, void, void>;
};

export type Painting = {
	id: PaintingId;
	title: string;
	artist: string;
	/** Design space every layer draws in. */
	width: number;
	height: number;
	/** Design point kept centred when cover framing crops. */
	focus: Vec;
	layers: ReadonlyArray<PaintLayer>;
};

/** Brush path in output uv (y up) with the draw-clock time of each point, for the fluid painter. */
export type Trace = {
	points: Array<{ x: number; y: number; t: number }>;
	width: number;
};
