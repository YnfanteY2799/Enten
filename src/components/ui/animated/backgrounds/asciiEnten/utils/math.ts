import type { RGB } from "./types.ts";

export function mulberry32(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Stateless integer hash → [0, 1). */
export function hash(n: number) {
	let x = n | 0;
	x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
	x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
	x ^= x >>> 16;
	return (x >>> 0) / 4294967296;
}

/** sub-cell samples per cell edge for the glyph raster */
export const SUB = 2;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : Math.min(v, b));

export const smoothstep = (a: number, b: number, v: number) => {
	const t = clamp((v - a) / (b - a), 0, 1);
	return t * t * (3 - 2 * t);
};

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function hexToRgb(hex: string): RGB {
	const h = hex.replace("#", "");
	const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

let scratch: CanvasRenderingContext2D | null = null;

/** Any CSS colour → an opaque RGBA pixel packed for a Uint32Array view of ImageData. Reuses one 1×1 canvas, since the atlas packs ~45 inks per build. */
export function packColor(css: string): number {
	if (!scratch) {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = 1;
		scratch = canvas.getContext("2d", { willReadFrequently: true })!;
	}
	scratch.fillStyle = "#000";
	scratch.fillRect(0, 0, 1, 1);
	scratch.fillStyle = css;
	scratch.fillRect(0, 0, 1, 1);
	const pixel = new Uint8ClampedArray(4);
	pixel.set(scratch.getImageData(0, 0, 1, 1).data);
	pixel[3] = 255;
	return new Uint32Array(pixel.buffer)[0];
}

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

/**
 * A thin dark band around every sprite (fish, frogs, birds, blades): the cells next to a sprite drop their water
 * glyphs and dim their decor, so each silhouette stands clear of the water and of its neighbours.
 *
 * cov  — the cell holds a sprite: 1 a creature (fish, frog), 2 an egg element (blade, sword, bird)
 * halo — the highest sprite level within HALO_DX columns / HALO_DY rows, when it is above the cell's own: a water
 *        cell next to a fish gets 1, a fish next to a blade gets 2 (so egg elements stand clear of the fish too)
 */
export type SpriteHalo = {
	cov: Uint8Array;
	halo: Uint8Array;
	begin(cols: number, rows: number): void;
	/** mark every cell whose 2×2 block in a field is mostly covered */
	addField(d: Uint8ClampedArray, fw: number, level?: number): void;
	addCell(i: number, level?: number): void;
	finish(): void;
};

const HALO_DX = 2; // cells are narrow (9 × 14 px), so the band runs a little wider sideways
const HALO_DY = 1;
const COVER_A = 70;

export function createSpriteHalo(): SpriteHalo {
	let cols = 0;
	let rows = 0;
	const self: SpriteHalo = {
		cov: new Uint8Array(0),
		halo: new Uint8Array(0),
		begin(c: number, r: number) {
			cols = c;
			rows = r;
			const n = c * r;
			if (self.cov.length !== n) {
				self.cov = new Uint8Array(n);
				self.halo = new Uint8Array(n);
			} else self.cov.fill(0);
		},
		addField(d: Uint8ClampedArray, fw: number, level = 1) {
			const cov = self.cov;
			for (let r = 0; r < rows; r++) {
				const row = r * SUB * fw;
				for (let c = 0; c < cols; c++) {
					const o = (row + c * SUB) * 4 + 3;
					const o2 = o + fw * 4;
					// two of the four quarter-cells covered
					const n = (d[o] > COVER_A ? 1 : 0) + (d[o + 4] > COVER_A ? 1 : 0) + (d[o2] > COVER_A ? 1 : 0) + (d[o2 + 4] > COVER_A ? 1 : 0);
					const i = r * cols + c;
					if (n >= 2 && cov[i] < level) cov[i] = level;
				}
			}
		},
		addCell(i: number, level = 1) {
			if (self.cov[i] < level) self.cov[i] = level;
		},
		finish() {
			const { cov, halo } = self;
			halo.fill(0);
			for (let r = 0; r < rows; r++)
				for (let c = 0; c < cols; c++) {
					const lv = cov[r * cols + c];
					if (!lv) continue;
					const r0 = Math.max(0, r - HALO_DY);
					const r1 = Math.min(rows - 1, r + HALO_DY);
					const c0 = Math.max(0, c - HALO_DX);
					const c1 = Math.min(cols - 1, c + HALO_DX);
					for (let rr = r0; rr <= r1; rr++)
						for (let cc = c0; cc <= c1; cc++) {
							const j = rr * cols + cc;
							if (cov[j] < lv && halo[j] < lv) halo[j] = lv;
						}
				}
		},
	};
	return self;
}
