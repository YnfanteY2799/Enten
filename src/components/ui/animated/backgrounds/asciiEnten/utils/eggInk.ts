import { FIN_SWORD_AT, FIN_SWORD_REVEAL, FIN_WORDS } from "./finale.ts";
import { clamp } from "./math.ts";
import type { SwordLayout } from "./eggs.ts";
import type { RGB } from "./types.ts";
import type { FishPopulation } from "./fishPopulation.ts";
import type { KanjiState } from "./kanjiEgg.ts";
import { clearFx, inkCells, makeFxBuf, entenSword, paintBorder } from "./eggs.ts";

/** The easter eggs' ink: the kanji's faint ink and border effect, and the Enten finale's brushed kanji and sword. Call `paint` once a frame; the buffers it fills are then read from the returned object. */
export function createEggInk(env: { kegg: KanjiState; orbitGeom: FishPopulation["orbitGeom"] }) {
	const { kegg, orbitGeom } = env;
	let kjMask = new Uint8Array(0);
	let kjVer = -1;
	let fxBuf = makeFxBuf(0, 0);
	let finMask = new Uint8Array(0);
	let finCol = new Uint8Array(0);
	let finOrder = new Float32Array(0);
	let finKey = "";
	let sword: SwordLayout | null = null;
	let swGeom: [number, number, number] | null = null;
	let swDraw = 1;
	let swIdx = new Int32Array(0);

	const paint = (p: { cols: number; rows: number; t: number; cw: number; ch: number; finT: number; finVis: number }) => {
		const { cols, rows, t, cw, ch, finT, finVis } = p;
		// ---- easter eggs: the kanji's faint ink + its border effect, and the Enten finale's brushed kanji
		const nCells = cols * rows;
		const kjOn = kegg.vis > 0.01;
		if (kjOn && (kjVer !== kegg.ver || kjMask.length !== nCells)) {
			if (kjMask.length !== nCells) kjMask = new Uint8Array(nCells);
			else kjMask.fill(0);
			inkCells(kegg.blade.kanji, false, kegg.x0, kegg.y0, kegg.size, 0, cols, rows, cw, ch, kjMask, null, 0, null, 0, 0);
			kjVer = kegg.ver;
		}
		if (fxBuf.cols !== cols || fxBuf.rows !== rows) fxBuf = makeFxBuf(cols, rows);
		else clearFx(fxBuf);
		if (kjOn) paintBorder(kegg.blade.id, fxBuf, cw, ch, t, kegg.vis);
		const kjInk = kegg.blade.ink;
		const kjK = kegg.vis * 0.34;
		const kjDim = 1 - 0.42 * kegg.vis;
		const kjFish: RGB = [(kjInk[0] / 255) * 0.6 + 0.42, (kjInk[1] / 255) * 0.6 + 0.42, (kjInk[2] / 255) * 0.6 + 0.42];
		const finOn = finVis > 0.01 && finT >= 0;
		if (finOn) {
			const g = orbitGeom();
			const key = `${cols}|${rows}|${Math.round(g.cx)}|${Math.round(g.cy)}|${Math.round(g.rx)}|${Math.round(g.ry)}`;
			if (key !== finKey) {
				finKey = key;
				if (finMask.length !== nCells) {
					finMask = new Uint8Array(nCells);
					finCol = new Uint8Array(nCells);
					finOrder = new Float32Array(nCells);
				} else finMask.fill(0);
				// three vertical words inside the ring, around the heading: 復讐 (right) · 剣 · 平和 (left)
				const R = Math.min(g.rx, g.ry);
				const cs = clamp(R * 0.46, 60, 230);
				const gap = cs * 0.06;
				const spans = [
					[0, 2.0],
					[2.2, 1.2],
					[3.6, 2.0],
				];
				FIN_WORDS.forEach((w, k) => {
					const n = [...w.chars].length;
					const hgt = n * cs + (n - 1) * gap;
					const x = g.cx + (1 - k) * cs * 1.3;
					const y0 = g.cy - hgt / 2;
					inkCells(w.chars, true, x - cs / 2, y0, cs, gap, cols, rows, cw, ch, finMask, finCol, k, finOrder, spans[k][0], spans[k][1]);
				});
				// Enten and its saya lie on a diagonal across the ring (hilts top right, tips bottom left), as in the reference photo;
				// R = the free radius inside the koi
				swGeom = [g.cx, g.cy, Math.min(g.rx, g.ry) * 0.86];
				sword = entenSword(swGeom[0], swGeom[1], swGeom[2], 1, cw, ch, cols, rows);
				swDraw = 1;
				if (swIdx.length !== nCells) swIdx = new Int32Array(nCells);
				swIdx.fill(-1);
				sword.cells.forEach((sc, k) => (swIdx[sc.i] = k));
			}
		}
		// the sword: inked in from the pommel to the tip once the three kanji are drawn, then a glint runs down the blade now and then
		const swT = finT - FIN_SWORD_AT;
		const swOn = finOn && !!sword && swT > 0;
		const swK = swOn ? clamp(swT / FIN_SWORD_REVEAL, 0, 1) : 0;
		const glintPos = swT > FIN_SWORD_REVEAL ? ((swT - FIN_SWORD_REVEAL) % 4.2) / 1.1 - 0.15 : -9;
		// the blade slides out of the habaki, point first, once the hilt is inked
		if (finOn && sword && swGeom) {
			const u = clamp((swT / FIN_SWORD_REVEAL - 0.3) / 0.55, 0, 1);
			const e = swT <= 0 ? 1 : 1 - (1 - u) ** 2;
			if (e !== swDraw) {
				swDraw = e;
				for (const sc of sword.cells) swIdx[sc.i] = -1;
				sword = entenSword(swGeom[0], swGeom[1], swGeom[2], e, cw, ch, cols, rows);
				sword.cells.forEach((sc, k) => (swIdx[sc.i] = k));
			}
		}
		return { kjOn, kjInk, kjK, kjDim, kjFish, finOn, swT, swOn, swK, glintPos };
	};

	return {
		paint,
		get kjMask() {
			return kjMask;
		},
		get fxBuf() {
			return fxBuf;
		},
		get finMask() {
			return finMask;
		},
		get finCol() {
			return finCol;
		},
		get finOrder() {
			return finOrder;
		},
		get sword() {
			return sword;
		},
		get swIdx() {
			return swIdx;
		},
	};
}
