/**
 * The light palette: the scene drawn as ink on paper instead of light on dark. The renderer picks between the two at
 * the colour stage only (the shapes, sim and glyph choices are the same), so dark mode is untouched.
 *
 * - Empty cells are exactly the page's own background; nothing is drawn for them.
 * - A tile is "ink": the stronger the dark-mode brightness, the more of the thing's deep colour covers the paper, so a
 *   bright tile becomes a saturated, dark-enough tile and a dim one a pale tint (never a white tile).
 * - Fish, pads and flowers have hand-picked light colours (koi orange / red / white-with-ink-edge, dark sharks, green pads,
 *   pink / yellow / lavender petals); their outline tiles are dark ink.
 * - Glyph inks come from a second atlas colour table (darker than paper, hue kept; water ink a faint blue-grey).
 */
import { clamp } from "../math.ts";
import type { RGB } from "../types.ts";

/** which colour scheme the frame being drawn is in (set by the renderer; the effects' washes read it) */
export const view = { light: false };

/** water marks (crests, glints, rings, caustics, bubbles) are near-black ink at this multiple of their dark-mode alpha (capped, so the fish read first) */
export const LIGHT_WATER_K = 5;

const smooth = (a: number, b: number, x: number) => {
	const t = clamp((x - a) / (b - a), 0, 1);
	return t * t * (3 - 2 * t);
};

/** the output colour of the last map call, 0..255 (scratch: no allocation in the cell pass) */
export const lt: [number, number, number] = [0, 0, 0];

/** a colour (0..1 channels) pushed to its saturated, deeper self: the ink a bright tint becomes on paper */
export function deepen(out: [number, number, number], r: number, g: number, b: number): [number, number, number] {
	const mx = Math.max(r, g, b, 1e-4);
	const mn = Math.min(r, g, b);
	const s = (mx - mn) / mx;
	const w = smooth(0.05, 0.3, s);
	// chromatic: normalise to full value, push the hue, then darken a touch so it reads as ink
	const ur = r / mx;
	const ug = g / mx;
	const ub = b / mx;
	const m = (ur + ug + ub) / 3;
	const k = 1.18;
	const cr = clamp(m + (ur - m) * k, 0, 1) ** 1.25 * 0.84;
	const cg = clamp(m + (ug - m) * k, 0, 1) ** 1.25 * 0.84;
	const cb = clamp(m + (ub - m) * k, 0, 1) ** 1.25 * 0.84;
	// neutral: a dark slate
	out[0] = 0.16 * (1 - w) + cr * w;
	out[1] = 0.17 * (1 - w) + cg * w;
	out[2] = 0.2 * (1 - w) + cb * w;
	return out;
}

const dp: [number, number, number] = [0, 0, 0];

/**
 * A dark-mode tile colour (0..255 channels) as ink on `paper`: paper * (1 - A) + deep * A, with A the tile's brightness.
 * Writes `lt`.
 */
export function mapTile(r: number, g: number, b: number, paper: RGB): void {
	const mx = Math.max(r, g, b) / 255;
	const A = Math.min(1, clamp(mx, 0, 1) ** 0.85 * 1.22);
	deepen(dp, r, g, b);
	lt[0] = paper[0] * (1 - A) + dp[0] * 255 * A;
	lt[1] = paper[1] * (1 - A) + dp[1] * 255 * A;
	lt[2] = paper[2] * (1 - A) + dp[2] * 255 * A;
}

/** mix `lt` toward `paper` by k (0..1) */
export function toPaper(k: number, paper: RGB): void {
	lt[0] += (paper[0] - lt[0]) * k;
	lt[1] += (paper[1] - lt[1]) * k;
	lt[2] += (paper[2] - lt[2]) * k;
}

// ------------------------------------------------------------------ fish

/** non-koi species: their light body colour (0..1) */
const SPECIES_LIGHT: Record<string, RGB> = {
	hammerhead: [0.3, 0.34, 0.41],
	leopard: [0.47, 0.37, 0.26],
	reef: [0.27, 0.31, 0.36],
	minnow: [0.22, 0.5, 0.86],
	kodama: [0.16, 0.56, 0.55],
	saury: [0.2, 0.44, 0.9],
	tuna: [0.12, 0.26, 0.62],
	mackerel: [0.08, 0.52, 0.54],
	cod: [0.58, 0.45, 0.22],
};
const SPECIES_DEFAULT: RGB = [0.3, 0.34, 0.41];
/** koi inks (hand-picked): white, black and the chromatic patches */
const INK_BLACK: RGB = [0.13, 0.13, 0.16];

const lum01 = (c: RGB | ReadonlyArray<number>) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

export interface FishLightIn {
	species: string;
	/** koi variety or null */
	koi: boolean;
	/** the dark-mode tint this cell would use (base, pattern or fin) */
	tint: RGB;
	/** the species' base tint (for the pattern ratio) */
	baseTint: RGB;
	fin: boolean;
	/** body shade 0..1 (unscaled by the soft edge) */
	shade: number;
	/** field coverage 0..1 */
	a: number;
}

/** true when the last fishLight() gave a white (paper) patch */
export let wasWhite = false;

/** The body tile of a fish cell, as ink on paper. Writes `lt`. */
export function fishLight(f: FishLightIn, paper: RGB): void {
	const shade = f.shade;
	const t = f.tint;
	const mx = Math.max(t[0], t[1], t[2], 1e-4);
	const S = (mx - Math.min(t[0], t[1], t[2])) / mx;
	const Y = lum01(t);
	wasWhite = false;
	let r: number;
	let g: number;
	let b: number;
	if (f.koi) {
		if (S < 0.2 && Y > 0.62) {
			// a white patch: paper, a breath of shading, edged in ink by the outline tiles
			wasWhite = true;
			const k = 0.955 - 0.05 * (1 - shade);
			r = paper[0] * k;
			g = paper[1] * k;
			b = paper[2] * k;
			lt[0] = r;
			lt[1] = g;
			lt[2] = b;
			return;
		}
		if (S < 0.3) {
			// black (showa, karasu, a black patch): ink
			const k = 0.8 + 0.5 * shade;
			r = INK_BLACK[0] * k;
			g = INK_BLACK[1] * k;
			b = INK_BLACK[2] * k;
		} else {
			// red / orange / gold: the saturated, deep version of the tint
			const ur = t[0] / mx;
			const ug = t[1] / mx;
			const ub = t[2] / mx;
			const k = (0.8 + 0.25 * shade) * (0.88 + 0.12 * mx);
			r = ur ** 1.45 * k;
			g = ug ** 1.45 * k;
			b = ub ** 1.45 * k;
		}
	} else {
		const base = SPECIES_LIGHT[f.species] ?? SPECIES_DEFAULT;
		// a spot or fin pattern's own brightness against the species' (leopard spots dark, a pale belly light)
		const q = f.fin ? 1 : clamp(Y / Math.max(lum01(f.baseTint), 0.05), 0.35, 1.25);
		const k = (0.62 + 0.5 * shade) * q;
		r = base[0] * k;
		g = base[1] * k;
		b = base[2] * k;
	}
	lt[0] = clamp(r, 0, 1) * 255;
	lt[1] = clamp(g, 0, 1) * 255;
	lt[2] = clamp(b, 0, 1) * 255;
	// fins and soft edges are translucent: they let the paper through
	let tr = 0;
	if (f.fin) tr = 0.3;
	if (f.a < 0.7) tr = Math.max(tr, 0.3);
	if (tr > 0) toPaper(tr, paper);
}

/** The outline tile round a fish (its dark-mode rim): the body colour as dark ink. Call right after fishLight() with the same input. */
export function fishRim(f: FishLightIn, paper: RGB): void {
	const s0 = f.shade;
	const a0 = f.a;
	const fin0 = f.fin;
	f.shade = 0.55;
	f.a = 1;
	f.fin = false;
	fishLight(f, paper);
	f.shade = s0;
	f.a = a0;
	f.fin = fin0;
	const white = wasWhite;
	if (white) {
		lt[0] = OUTLINE[0];
		lt[1] = OUTLINE[1];
		lt[2] = OUTLINE[2];
	} else {
		// near-black, with a breath of the body's own colour
		lt[0] = OUTLINE[0] + lt[0] * 0.1;
		lt[1] = OUTLINE[1] + lt[1] * 0.1;
		lt[2] = OUTLINE[2] + lt[2] * 0.1;
	}
}

/** the ink of a fish's outline (0..255): near-black */
export const OUTLINE: readonly [number, number, number] = [17, 16, 19];

/** rainbow fish: the hue, deepened */
export function rainbowLight(rc: RGB, sh: number, fin: boolean, paper: RGB): void {
	deepen(dp, rc[0], rc[1], rc[2]);
	const k = 0.8 + 0.3 * sh;
	lt[0] = clamp(rc[0] ** 1.5 * 0.95 * k, 0, 1) * 255;
	lt[1] = clamp(rc[1] ** 1.5 * 0.95 * k, 0, 1) * 255;
	lt[2] = clamp(rc[2] ** 1.5 * 0.95 * k, 0, 1) * 255;
	if (fin) toPaper(0.45, paper);
}

// ------------------------------------------------------------------ decorations

const DECOR_LIGHT: Record<number, RGB> = {
	1: [0.58, 0.57, 0.54], // rock
	4: [0.5, 0.33, 0.17], // cattail
	5: [0.2, 0.6, 0.28], // lily pad
	6: [0.93, 0.34, 0.56], // petal (pink)
	7: [0.96, 0.68, 0.06], // flower centre
	9: [0.37, 0.6, 0.25], // moss
};
const PETAL_LIGHT: Record<number, RGB> = {
	0: [0.93, 0.34, 0.56], // pink
	1: [0.96, 0.74, 0.12], // yellow
	2: [0.62, 0.44, 0.86], // lavender
	3: [0.98, 0.84, 0.88], // white (a blush, with a rose edge)
};

/** petal colour index from the blue-channel flag (as petalTint) */
export const petalIndex = (flag: number) => (flag > 220 ? 3 : flag > 120 ? 2 : flag > 40 ? 1 : 0);

/**
 * A decoration tile as ink on paper. `shade` is the dark-mode shading (rim 0 .. highlight 1), `edge` a soft edge, `theme` an
 * optional themed tint (the blades egg) blended in by `themeK`. Writes `lt`.
 */
export function decorLight(kind: number, flag: number, shade: number, edge: boolean, themed: ReadonlyArray<number> | null, themeK: number, paper: RGB): void {
	const base = kind === 6 ? PETAL_LIGHT[petalIndex(flag)] : (DECOR_LIGHT[kind] ?? DECOR_LIGHT[5]);
	let r = base[0];
	let g = base[1];
	let b = base[2];
	if (themed && themeK > 0.003) {
		deepen(dp, themed[0], themed[1], themed[2]);
		r += (dp[0] - r) * themeK;
		g += (dp[1] - g) * themeK;
		b += (dp[2] - b) * themeK;
	}
	let k: number;
	if (kind === 6 || kind === 7) k = 0.9 + 0.1 * shade;
	else k = 0.42 + 0.64 * smooth(0.25, 0.8, shade); // pads and stones: a dark rim, a lighter back
	lt[0] = clamp(r * k, 0, 1) * 255;
	lt[1] = clamp(g * k, 0, 1) * 255;
	lt[2] = clamp(b * k, 0, 1) * 255;
	if (kind === 6 && shade < 0.45) {
		// the edge of a petal: a darker rose
		lt[0] *= 0.82;
		lt[1] *= 0.7;
		lt[2] *= 0.74;
	}
	if (edge) toPaper(0.3, paper);
}

// ------------------------------------------------------------------ glyph inks

/** A dark-mode glyph ink (light on dark) as the darker ink for paper: hue kept, lightness flipped (the brightest = the darkest). */
export function lightInk(r: number, g: number, b: number, water: boolean): number {
	const mx = Math.max(r, g, b) / 255;
	const mn = Math.min(r, g, b) / 255;
	const l = (mx + mn) / 2;
	const d = mx - mn;
	let s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
	let h = 0;
	if (d > 0) {
		if (mx === r / 255) h = ((((g - b) / 255 / d) % 6) + 6) % 6;
		else if (mx === g / 255) h = (b - r) / 255 / d + 2;
		else h = (r - g) / 255 / d + 4;
	}
	const l2 = water ? clamp(0.1 + 0.06 * (1 - l), 0.08, 0.16) : clamp(0.68 - 0.52 * l, 0.15, 0.5);
	s = water ? Math.min(0.25, s * 0.3) : Math.min(1, s * 1.1);
	const c = (1 - Math.abs(2 * l2 - 1)) * s;
	const x = c * (1 - Math.abs((h % 2) - 1));
	const m = l2 - c / 2;
	const [rr, gg, bb] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
	return Math.round((rr + m) * 255) | (Math.round((gg + m) * 255) << 8) | (Math.round((bb + m) * 255) << 16);
}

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
