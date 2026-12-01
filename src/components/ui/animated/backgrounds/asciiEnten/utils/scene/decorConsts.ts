import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

// decoration kinds, stored ×KIND_STEP in the green channel of the decor fields
export const KIND_STEP = 24;

export const K_ROCK = 1;
export const K_RIPPLE = 2;
export const K_REED = 3;
export const K_CATTAIL = 4;
export const K_LILY = 5;
export const K_PETAL = 6;
export const K_CENTER = 7;
export const K_SEAWEED = 8;
export const K_MOSS = 9;
export const K_CAUSTIC = 10;

export const DECOR_TINT: Record<number, RGB> = {
	[K_ROCK]: [0.95, 0.9, 0.84],
	[K_CATTAIL]: [0.9, 0.62, 0.42],
	[K_LILY]: [0.6, 0.95, 0.58],
	[K_PETAL]: [1.0, 0.42, 0.68],
	[K_CENTER]: [1.0, 0.84, 0.4],
	[K_MOSS]: [0.55, 0.85, 0.45],
};

// petal colours, carried in the blue channel
export const PETAL_PINK = 0;

export const PETAL_YELLOW = 80;
export const PETAL_LAVENDER = 160;
export const PETAL_WHITE = 255;
export const WHITE_PETAL: RGB = [1.0, 0.95, 0.97];
export const LAVENDER_PETAL: RGB = [0.78, 0.62, 1.0];
export const YELLOW_PETAL: RGB = [1.0, 0.86, 0.45];

export const petalTint = (flag: number): RGB => (flag > 220 ? WHITE_PETAL : flag > 120 ? LAVENDER_PETAL : flag > 40 ? YELLOW_PETAL : DECOR_TINT[K_PETAL]);

export const DECOR_GLYPHS: Record<number, string> = {
	[K_ROCK]: ".:o%",
	[K_CATTAIL]: "#8%",
	[K_LILY]: "%S8X:",
	[K_PETAL]: "*%@*",
	[K_CENTER]: "o@*",
	[K_MOSS]: ',;:"',
};

export const REED_GLYPHS = ["|", "/", "\\", "~", "("];

/** ripple ring glyphs by tangent: vertical, rising, falling, horizontal */
export const RING_GLYPHS = ["|", "/", "\\", "-"];

/**
 * Medium / high water: three slow wave trains (wavelength px, travel direction rad, speed px/s, domain warp that
 * bends their crests, crest threshold on sin). Crests run roughly across the pond, like moonlight on a dark surface.
 */
export const WAVE_TRAINS = [
	{ lam: 300, dir: 1.66, v: 15, wa: 1.5, wkx: 0.0047, wky: 0.0061, thr: 0.975 },
	{ lam: 190, dir: 1.22, v: 20, wa: 1.2, wkx: 0.0071, wky: 0.0052, thr: 0.972 },
	{ lam: 125, dir: 2.02, v: 26, wa: 0.9, wkx: 0.0093, wky: 0.0083, thr: 0.968 },
] as const;

/** Sub-cell edge glyphs, indexed by which quarter-cells are covered (bit 1 TL, 2 TR, 4 BL, 8 BR). */
export const SUBCELL_GLYPHS = ["", "`", "'", '"', ",", ":", "/", "/", ".", "\\", ":", "\\", "_", "_", "_", "o"];

/**
 * The contrast hierarchy, back to front: water < decorations < fish / creatures < egg elements.
 * Each layer's glyph alphas and tile colours are scaled by these, so the layers never compete.
 */

/** open-water swell, wave crests, caustics, wake: kept well under everything else */
export const WATER_K = 0.62;
/** wave glints (the brightest water marks) */
export const GLINT_K = 0.75;
/** ripple-ring glyphs (already tame) */
export const RING_K = 0.85;
/** seaweed and floor ripples */
export const FLOOR_K = 0.72;

/** decorations: pulled toward grey and dimmed a little, so fish stay the most saturated things in the pond */
export const DECOR_DESAT = 0.2;
export const DECOR_LUM = 0.9;
export const DECOR_GLYPH_K = 0.85;

/** a decoration cell right next to a sprite darkens, leaving a dark gap between the two */
export const HALO_DECOR = 0.5;
/** sprite level of egg elements (blades, the Enten sword, the pheasant / crow) in the halo mask */
export const EGG = 2;
/** a fish right next to an egg element dims to this */
export const HALO_EGG = 0.5;
/** ripple rings crossing a sprite's halo */
export const HALO_RING = 0.45;

/** a fish's soft edge: a dim tile of its own colour (the silhouette reads as one shape, not a glyph fuzz) */
export const RIM_LUM = 0.42;
/** fish body glyphs: quieter, so the colour carries the shape */
export const FISH_GLYPH_K = 0.7;

/** Pull an RGB tint toward its own grey by k. Writes into out (no allocation). */
export function desaturate(out: [number, number, number], r: number, g: number, b: number, k: number): [number, number, number] {
	const m = (r + g + b) / 3;
	out[0] = r + (m - r) * k;
	out[1] = g + (m - g) * k;
	out[2] = b + (m - b) * k;
	return out;
}
