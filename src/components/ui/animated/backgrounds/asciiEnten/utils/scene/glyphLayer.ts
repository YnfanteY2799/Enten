import { DECOR_GLYPHS, DECOR_TINT, K_CATTAIL, K_CENTER, K_LILY, K_MOSS, K_PETAL, K_ROCK, REED_GLYPHS, SUBCELL_GLYPHS } from "./decorConsts.ts";
import { FX_CHARS, FX_INKS, FIN_TINT } from "../eggs/eggs.ts";
import { FROG_GLYPHS } from "../pond/frogs.ts";
import { clamp } from "../math.ts";
import { lightInk, packColor } from "./lightPalette.ts";
import { SUB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";

export interface GlyphSet {
	dense: string;
	medium: string;
	light: string;
	edge: string;
}

// Atlas ink indices: the first entries of BASE_INKS, in this order (9 was the frog ink, unused since frogs became sprites).
export const BLACK = 0;
export const WHITE = 1;
export const REED = 2;
export const RIPPLE = 3;
export const BUBBLE = 4;
export const SEAWEED = 5;
export const CAUSTIC = 6;
export const DRAGON = 7;
export const WING = 8;
export const WATER_INK = 10;
export const RING_INK = 11;
export const TONGUE_INK = 12;
export const FLY_INK = 13;
export const CREST_INK = 14;
export const CREST_HI = 15;
export const GLINT = 16;
export const CAUSTIC_LT = 17;
export const DROP_INK = 18;
export const BIRD_EDGE = 19;
export const BIRD_IRIS = 20;

/** the water's own marks: in light mode they are drawn fainter, in a blue-grey ink */
const WATERISH = new Set([RIPPLE, BUBBLE, CAUSTIC, WATER_INK, RING_INK, CREST_INK, CREST_HI, GLINT, CAUSTIC_LT, DROP_INK]);
export const isWaterInk = (ink: number) => WATERISH.has(ink);

const BASE_INKS: ReadonlyArray<string> = [
	"#000",
	"#fff",
	"rgb(105,175,125)",
	"rgb(150,185,200)",
	"rgb(180,214,228)",
	"rgb(70,165,140)",
	"rgb(165,212,232)",
	"rgb(80,215,205)",
	"rgb(205,228,240)",
	"rgb(128,210,108)",
	"rgb(92,150,165)",
	"rgb(150,196,212)",
	"rgb(255,120,140)",
	"rgb(196,196,178)",
	"rgb(64,168,184)",
	"rgb(140,226,240)",
	"rgb(236,252,255)",
	"rgb(80,156,176)",
	"rgb(186,234,246)",
	"rgb(196,168,120)",
	"rgb(150,124,255)",
];

export interface GlyphLayer {
	/** The offscreen canvas the stamped glyphs are uploaded to; draw it over the tiles. */
	readonly canvas: HTMLCanvasElement;
	/** Atlas ink per decoration kind. */
	readonly decorInk: Record<number, number>;
	/** First atlas ink of the accent colours. */
	readonly accentInk: number;
	/** First atlas ink of the egg effects (eggs.ts FX_INKS). */
	readonly fxInk0: number;
	/** First atlas ink of the finale's three ink colours. */
	readonly finInk0: number;
	/** Draw with the light (ink on paper) colour table, or the dark one. Takes effect at the next flush. */
	setLight(on: boolean): void;
	/** Rebuild the atlas when the pixel ratio, accent colours or glyph sets changed (or when `force`, e.g. once the font arrives). */
	build(dpr: number, accentColors: ReadonlyArray<string>, glyphs: GlyphSet, force?: boolean): void;
	/** Size the draw lists and the pixel buffer for a canvas of `width`×`height` device px holding `cells` cells. */
	resize(width: number, height: number, cells: number): void;
	/** Start a frame's draw list. */
	begin(): void;
	/** Queue one glyph at (x, y) CSS px; faint or unknown glyphs are dropped. */
	put(ch: string, ink: number, x: number, y: number, alpha: number): void;
	/** Everything queued after this may share a cell with a glyph already queued, so stamping clears the cell first. */
	endCellPass(): void;
	/** Stamp every queued glyph into the pixel buffer and upload it to `canvas`. */
	flush(dpr: number): void;
}

/** Every glyph pre-rendered once per ink colour, then blitted from per-character coverage masks. */
export function createGlyphLayer(cellWidth: number, cellHeight: number): GlyphLayer {
	const atlas = document.createElement("canvas");
	const layer = document.createElement("canvas");
	const layerContext = layer.getContext("2d")!;
	const decorInk: Record<number, number> = {};
	const charIndex = new Map<string, number>();

	let accentInk = 0;
	let fxInk0 = 0;
	let finInk0 = 0;
	let atlasKey = "";
	let lightOn = false;
	/** ink colours as little-endian RGB words, ready to OR with an alpha byte */
	let inkRGB = new Uint32Array(0);
	let inkDark = new Uint32Array(0);
	let inkLightRGB = new Uint32Array(0);
	let aw = 1;
	let ah = 1;
	// sparse copy of the coverage masks: only covered pixels, so stamping skips the empty ~75% of each cell
	let maskStart = new Int32Array(0);
	let maskY = new Uint8Array(0);
	let maskX = new Uint8Array(0);
	let maskV = new Uint8Array(0);

	// per-frame draw lists (filled during the cell pass, flushed afterwards)
	let gX = new Float32Array(0);
	let gY = new Float32Array(0);
	let gC = new Uint16Array(0);
	let gI = new Uint8Array(0);
	let gA = new Uint8Array(0);
	let gN = 0;
	let gCellN = 0;
	// a CPU pixel buffer the glyphs are stamped into, uploaded once per frame
	let glyphImg = new ImageData(1, 1);
	let glyph32 = new Uint32Array(0);
	let stamped = new Int32Array(0); // top-left pixel offset of last frame's stamps, to clear just those
	let stampedN = 0;

	function build(dpr: number, accentColors: ReadonlyArray<string>, glyphs: GlyphSet, force = false): void {
		const key = `${dpr}|${cellWidth}|${cellHeight}|${accentColors.join()}|${Object.values(glyphs).join()}`;
		if (!force && key === atlasKey) return;
		atlasKey = key;
		const inks = [...BASE_INKS];
		for (const k of [K_ROCK, K_CATTAIL, K_LILY, K_PETAL, K_CENTER, K_MOSS]) {
			decorInk[k] = inks.length;
			const t = DECOR_TINT[k];
			inks.push(`rgb(${(t[0] * 255) | 0},${(t[1] * 255) | 0},${(t[2] * 255) | 0})`);
		}
		fxInk0 = inks.length;
		inks.push(...FX_INKS);
		finInk0 = inks.length;
		for (const c of FIN_TINT) inks.push(`rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0})`);
		accentInk = inks.length;
		inks.push(...accentColors);
		inkDark = new Uint32Array(inks.map((c) => packColor(c) & 0xffffff));
		// the light table: the same inks, flipped to darker-than-paper tones (black and white stay as they are)
		inkLightRGB = new Uint32Array(
			inkDark.map((p, i) => (i === BLACK || i === WHITE ? p : lightInk(p & 255, (p >> 8) & 255, (p >> 16) & 255, WATERISH.has(i)))),
		);
		inkRGB = lightOn ? inkLightRGB : inkDark;
		const chars = new Set<string>(
			[
				...Object.values(glyphs),
				...Object.values(DECOR_GLYPHS),
				...REED_GLYPHS,
				...SUBCELL_GLYPHS,
				"o.O~-=+x|/\\*,^'≈·‿⌒<>v#()w_@&%8",
				FROG_GLYPHS,
				FX_CHARS,
			]
				.join("")
				.split(""),
		);
		charIndex.clear();
		for (const ch of chars) charIndex.set(ch, charIndex.size);
		aw = Math.ceil(cellWidth * dpr);
		ah = Math.ceil(cellHeight * dpr);
		atlas.width = aw * charIndex.size;
		atlas.height = ah;
		const a = atlas.getContext("2d", { willReadFrequently: true })!;
		a.clearRect(0, 0, atlas.width, atlas.height);
		a.font = `600 ${Math.round(cellHeight * 0.84 * dpr)}px 'Geist Mono Variable', 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace`;
		a.textAlign = "center";
		a.textBaseline = "middle";
		a.fillStyle = "#fff";
		for (const [ch, k] of charIndex) a.fillText(ch, (k + 0.5) * aw, (cellHeight / 2 + 0.5) * dpr);
		const d = a.getImageData(0, 0, atlas.width, ah).data;
		// one coverage mask (aw×ah bytes) per character, rasterised once with the real font
		const masks = new Uint8Array(charIndex.size * aw * ah);
		for (let k = 0; k < charIndex.size; k++)
			for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) masks[(k * ah + y) * aw + x] = d[(y * atlas.width + k * aw + x) * 4 + 3];
		let nz = 0;
		for (let q = 0; q < masks.length; q++) if (masks[q]) nz++;
		maskStart = new Int32Array(charIndex.size + 1);
		maskY = new Uint8Array(nz);
		maskX = new Uint8Array(nz);
		maskV = new Uint8Array(nz);
		let w = 0;
		for (let k = 0; k < charIndex.size; k++) {
			maskStart[k] = w;
			for (let y = 0; y < ah; y++)
				for (let x = 0; x < aw; x++) {
					const m = masks[(k * ah + y) * aw + x];
					if (m) {
						maskY[w] = y;
						maskX[w] = x;
						maskV[w++] = m;
					}
				}
		}
		maskStart[charIndex.size] = w;
	}

	function setLight(on: boolean): void {
		lightOn = on;
		inkRGB = on ? inkLightRGB : inkDark;
	}

	function resize(width: number, height: number, cells: number): void {
		const n = cells + 1024;
		gX = new Float32Array(n);
		gY = new Float32Array(n);
		gC = new Uint16Array(n);
		gI = new Uint8Array(n);
		gA = new Uint8Array(n);
		layer.width = width;
		layer.height = height;
		glyphImg = new ImageData(width, height);
		glyph32 = new Uint32Array(glyphImg.data.buffer);
		stamped = new Int32Array(n);
		stampedN = 0;
	}

	function begin(): void {
		gN = 0;
	}

	function put(ch: string, ink: number, x: number, y: number, alpha: number): void {
		const k = charIndex.get(ch);
		const lv = Math.round(clamp(alpha, 0, 1) * 255);
		if (k === undefined || lv < 3 || gN >= gX.length) return;
		gX[gN] = x;
		gY[gN] = y;
		gC[gN] = k;
		gI[gN] = ink;
		gA[gN] = lv;
		gN++;
	}

	function endCellPass(): void {
		gCellN = gN;
	}

	function flush(dpr: number): void {
		// stamp glyphs into the pixel buffer (cells never overlap, so plain writes, no blending)
		const CW = layer.width;
		const CH = layer.height;
		for (let k = 0; k < stampedN; k++) {
			const o = stamped[k];
			for (let yy = 0; yy < ah; yy++) glyph32.fill(0, o + yy * CW, o + yy * CW + aw);
		}
		stampedN = 0;
		for (let k = 0; k < gN; k++) {
			const ox = Math.round(gX[k] * dpr);
			const oy = Math.round(gY[k] * dpr);
			if (ox < 0 || oy < 0 || ox + aw > CW || oy + ah > CH) continue;
			const o = oy * CW + ox;
			stamped[stampedN++] = o;
			// glyphs added after the cell pass (bubbles, dragonflies) may share a cell: clear it first
			if (k >= gCellN) for (let yy = 0; yy < ah; yy++) glyph32.fill(0, o + yy * CW, o + yy * CW + aw);
			const rgbw = inkRGB[gI[k]];
			const al = gA[k] + 1;
			const ch0 = gC[k];
			for (let q = maskStart[ch0], qe = maskStart[ch0 + 1]; q < qe; q++)
				glyph32[o + maskY[q] * CW + maskX[q]] = (rgbw | (((maskV[q] * al) >> 8) << 24)) >>> 0;
		}
		layerContext.putImageData(glyphImg, 0, 0);
	}

	return {
		canvas: layer,
		decorInk,
		get accentInk(): number {
			return accentInk;
		},
		get fxInk0(): number {
			return fxInk0;
		},
		get finInk0(): number {
			return finInk0;
		},
		build,
		setLight,
		resize,
		begin,
		put,
		endCellPass,
		flush,
	};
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
