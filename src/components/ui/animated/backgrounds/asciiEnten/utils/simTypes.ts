import type { KoiVariety } from "./types.ts";

/** Counts and sizes parsed from `countsKey`; a change rebuilds (or reconciles) the fish. */
export interface Counts {
	koi: number;
	sharks: number;
	ghosts: number;
	enten: boolean;
	schools: number;
	extra: Array<number>;
	schoolSize: number;
	sharkScale: number;
	entenKoi: ReadonlyArray<KoiVariety> | null;
}

export interface Dragonfly {
	x: number;
	y: number;
	tx: number;
	ty: number;
	heading: number;
	rest: number;
	phase: number;
}

/** A ripple ring on the water surface. */
export interface Wave {
	x: number;
	y: number;
	age: number;
	life: number;
	ringSpeed: number;
	amp: number;
}

/** High water: a splash droplet thrown from a click. */
export interface Drop {
	x: number;
	y: number;
	vx: number;
	vy: number;
	z: number;
	vz: number;
}

export type KanjiPhase = "off" | "gather" | "hold" | "scatter";
