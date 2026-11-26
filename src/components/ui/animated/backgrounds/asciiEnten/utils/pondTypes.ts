import type { PondDecorations } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

export interface Lily {
	x: number;
	y: number;
	r: number;
	rot: number;
	phase: number;
	/** colour = petal flag; bloom ≥ 0: the flower slowly opens and closes (phase), −1 = always open */
	flower: null | { r: number; color: number; dx: number; dy: number; rot: number; bloom: number };
}

export interface Reed {
	x: number;
	y: number;
	len: number;
	lean: number;
	phase: number;
	cattail: boolean;
}

export interface Lantern {
	x: number;
	y: number;
	s: number;
}

export interface Petal {
	x: number;
	y: number;
	rot: number;
	vr: number;
	color: number;
	age: number;
	life: number;
	phase: number;
}

export interface Rock {
	x: number;
	y: number;
	rx: number;
	ry: number;
	rot: number;
	shade: number;
}

export interface Bubble {
	x: number;
	y: number;
	vy: number;
	phase: number;
	age: number;
	life: number;
}

export interface Ripple {
	x: number;
	y: number;
	r0: number;
	age: number;
}

export interface Pond {
	/** 0 none, 1 small, 2 medium, 3 full */
	level: number;
	lilies: Array<Lily>;
	reeds: Array<Reed>;
	rocks: Array<Rock>;
	seaweed: Array<Reed>;
	moss: Array<Rock>;
	lantern: Lantern | null;
	caustics: boolean;
	sources: Array<[number, number]>;
}

export const EMPTY_POND: Pond = {
	level: 0,
	lilies: [],
	reeds: [],
	rocks: [],
	seaweed: [],
	moss: [],
	lantern: null,
	caustics: false,
	sources: [],
};
export type DecorConfig = Required<Omit<PondDecorations, "level">> & { level: number };

/** An ellipse band kept clear of decorations (the Enten orbit). */
export interface Ring {
	cx: number;
	cy: number;
	rx: number;
	ry: number;
	pad: number;
}
