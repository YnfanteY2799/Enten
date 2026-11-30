/**
 * Easter-egg helpers for <AsciiSharks />: kanji bitmaps → ink cells (the Enten finale), the effect inks, and the
 * per-cell effect buffer the blades egg paints into. Pure functions: everything is written into plain typed arrays
 * that the component's cell pass reads.
 */
import { KANJI_SANS, KANJI_SERIF, KANJI_SIZE } from "./kanjiBitmaps.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

// ---------------------------------------------------------------- kanji bitmaps

const bmCache = new Map<string, Uint8Array>();
/** 64×64 bitmap (1 = ink) of a kanji; serif = the brush-like Mincho used by the Enten finale */
export function kanjiBitmap(ch: string, serif = false): Uint8Array {
	const key = (serif ? "s" : "g") + ch;
	let bm = bmCache.get(key);
	if (bm) return bm;
	const src = (serif ? KANJI_SERIF : KANJI_SANS)[ch] ?? KANJI_SANS[ch] ?? KANJI_SERIF[ch];
	bm = new Uint8Array(KANJI_SIZE * KANJI_SIZE);

	if (src) {
		const bin = atob(src);
		for (let i = 0; i < bm.length; i++) bm[i] = (bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
	}

	bmCache.set(key, bm);
	return bm;
}

export function inkCells(
	chars: string,
	serif: boolean,
	x0: number,
	y0: number,
	size: number,
	gap: number,
	cols: number,
	rows: number,
	cw: number,
	ch: number,
	mask: Uint8Array,
	colour: Uint8Array | null,
	colourId: number,
	order: Float32Array | null,
	orderBase: number,
	orderSpan: number,
) {
	const N = KANJI_SIZE;
	const list = [...chars];
	const total = list.length * size + (list.length - 1) * gap;
	const c0 = Math.max(0, Math.floor(x0 / cw));
	const c1 = Math.min(cols - 1, Math.ceil((x0 + size) / cw));
	const r0 = Math.max(0, Math.floor(y0 / ch));
	const r1 = Math.min(rows - 1, Math.ceil((y0 + total) / ch));
	list.forEach((chr, ci) => {
		const bm = kanjiBitmap(chr, serif);
		const top = y0 + ci * (size + gap);
		for (let r = r0; r <= r1; r++)
			for (let c = c0; c <= c1; c++) {
				let m = 0;
				for (let q = 0; q < 4; q++) {
					const px = (c + 0.25 + 0.5 * (q & 1)) * cw;
					const py = (r + 0.25 + 0.5 * (q >> 1)) * ch;
					const bx = Math.floor(((px - x0) / size) * N);
					const by = Math.floor(((py - top) / size) * N);
					if (bx >= 0 && by >= 0 && bx < N && by < N && bm[by * N + bx]) m |= 1 << q;
				}
				if (!m) continue;
				const i = r * cols + c;
				mask[i] |= m;
				if (colour) colour[i] = colourId;
				// brush order: down the column, stroke by stroke-ish (a little noise so the edge is ragged)
				if (order) {
					const v = (r * ch + ch / 2 - y0) / total;
					const h = Math.sin(i * 12.9898) * 43758.5453;
					order[i] = orderBase + orderSpan * Math.min(1, Math.max(0, v + (h - Math.floor(h) - 0.5) * 0.06));
				}
			}
	});
}

// ---------------------------------------------------------------- effect inks and the effect buffer

/** ink colours the egg effects use (appended to the component's glyph atlas) */
export const FX_INKS = [
	"rgb(232,72,58)", // 0 goldfish red
	"rgb(120,20,26)", // 1 dark red ink
	"rgb(240,236,226)", // 2 pale white
	"rgb(150,200,255)", // 3 lightning blue
	"rgb(225,240,255)", // 4 lightning white
	"rgb(150,214,232)", // 5 ice
	"rgb(130,150,170)", // 6 mist
	"rgb(176,160,196)", // 7 web lavender
	"rgb(255,58,58)", // 8 spider eye red
	"rgb(236,96,120)", // 9 flower pink
	"rgb(200,120,240)", // 10 purple
	"rgb(240,90,190)", // 11 magenta
	"rgb(246,204,92)", // 12 gold
	"rgb(90,210,200)", // 13 teal
	"rgb(160,160,176)", // 14 feather grey
	"rgb(255,190,60)", // 15 owl amber
	"rgb(255,130,40)", // 16 flame orange
	"rgb(255,226,120)", // 17 flame yellow
	"rgb(176,196,255)", // 18 star blue
	"rgb(250,226,70)", // 19 mimosa yellow
	"rgb(170,220,255)", // 20 water drop
	"rgb(255,120,40)", // 21 ember
	"rgb(255,238,176)", // 22 spark
	"rgb(140,162,190)", // 23 steel
	"rgb(22,20,18)", // 24 lacquer black
	"rgb(214,182,104)", // 25 dull gold
	"rgb(252,252,255)", // 26 bright white (Enten's tsuka diamonds, hamon)
	"rgb(92,96,106)", // 27 dark pewter
	"rgb(176,182,194)", // 28 silver
	"rgb(112,190,120)", // 29 lily-pad green
	"rgb(196,210,255)", // 30 storm glow
	"rgb(255,196,214)", // 31 sakura
	"rgb(214,214,200)", // 32 fishing line
	"rgb(255,96,72)", // 33 bobber red
] as const;
/** extra glyphs the effects need in the atlas */
export const FX_CHARS = "UCDn^v<>/\\|-~*+x·.,:o@%#='`\"(){}sSXWMmw[]_&8";

export interface FxBuf {
	cols: number;
	rows: number;
	/** packed tile colour (r | g << 8 | b << 16), or -1 for none */
	tile: Int32Array;
	ch: Array<string>;
	ink: Uint8Array;
	a: Float32Array;
	touched: Array<number>;
}
export function makeFxBuf(cols: number, rows: number): FxBuf {
	const n = cols * rows;
	return {
		cols,
		rows,
		tile: new Int32Array(n).fill(-1),
		ch: new Array<string>(n).fill(""),
		ink: new Uint8Array(n),
		a: new Float32Array(n),
		touched: [],
	};
}
export function clearFx(b: FxBuf) {
	for (const i of b.touched) {
		b.tile[i] = -1;
		b.ch[i] = "";
		b.a[i] = 0;
	}
	b.touched.length = 0;
}

const sat = (x: number): number => Math.min(Math.max(x, 0), 1);
const pack = (r: number, g: number, b: number) =>
	Math.round(sat(r / 255) * 255) | (Math.round(sat(g / 255) * 255) << 8) | (Math.round(sat(b / 255) * 255) << 16);

/**
 * Write one cell of the effect buffer, unless a stronger mark is already there (or always, with `over`, for things
 * drawn on top). The tile is scaled by `a`.
 */
export function fxPut(b: FxBuf, c: number, r: number, g: string, ink: number, a: number, tile?: RGB | null, over = false) {
	if (c < 0 || r < 0 || c >= b.cols || r >= b.rows || a <= 0.02) return;
	const i = r * b.cols + c;
	if (!over && b.a[i] >= a) return;
	if (b.a[i] === 0 && b.tile[i] === -1) b.touched.push(i);
	b.ch[i] = g;
	b.ink[i] = ink;
	b.a[i] = Math.min(1, a);
	if (tile) b.tile[i] = pack(tile[0] * Math.min(1, a), tile[1] * Math.min(1, a), tile[2] * Math.min(1, a));
}

/** ink of the three finale columns: vermilion (vengeance), steel (sword), jade (peace) */
export const FIN_TINT: Array<RGB> = [
	[0.93, 0.32, 0.22],
	[0.86, 0.9, 0.96],
	[0.58, 0.86, 0.7],
];

/** right to left, as vertical Japanese is read */
export const FIN_WORDS = [{ chars: "復讐" }, { chars: "剣" }, { chars: "平和" }];

/** seconds into the finale when Enten appears (the three kanji are drawn by then) */
export const FIN_SWORD_AT = 6.0;

/** the hilt inks in, then the blade slides out: this long in all */
export const FIN_SWORD_REVEAL = 2.4;

export const POPCOUNT4 = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];
