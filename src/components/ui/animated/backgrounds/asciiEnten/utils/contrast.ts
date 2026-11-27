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
