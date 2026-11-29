import { FIN_SWORD_AT, FIN_SWORD_REVEAL, FIN_WORDS } from "@/components/ui/animated/backgrounds/asciiEnten/utils/finale.ts";
import { entenNailed } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeArt.ts";
import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { inkCells } from "./eggs.ts";

import type { FishPopulation } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/population.ts";
import type { SwordLayout } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeArt.ts";

/** seconds after Enten has fully appeared before it is driven point-down into the pond, and how long that takes */
export const NAIL_AFTER = 2;
export const NAIL_TIME = 0.5;

/** The Enten finale's ink: the brushed kanji in the ring and the sword on top of it. Call `paint` once a frame; the buffers it fills are then read from the returned object. */
export function createEggInk(env: { orbitGeom: FishPopulation["orbitGeom"]; entenLength: FishPopulation["entenLength"] }) {
	const { orbitGeom, entenLength } = env;
	let finMask = new Uint8Array(0);
	let finCol = new Uint8Array(0);
	let finOrder = new Float32Array(0);
	let finKey = "";
	let sword: SwordLayout | null = null;
	let swGeom: { cx: number; cy: number; rx: number; ry: number } | null = null;
	let swDraw = 1;
	let swNail = 0;
	let swIdx = new Int32Array(0);

	/** half the ring koi's width, veil fins included */
	const koiHalf = () => entenLength() * 0.075;
	const paint = (p: { cols: number; rows: number; t: number; cw: number; ch: number; finT: number; finVis: number }) => {
		const { cols, rows, cw, ch, finT, finVis } = p;
		const nCells = cols * rows;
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
				// Enten lies on top of the ring, over its top edge
				swGeom = g;
				sword = entenNailed(swGeom, koiHalf(), 1, swNail, cw, ch, cols, rows);
				swDraw = 1;
				if (swIdx.length !== nCells) swIdx = new Int32Array(nCells);
				swIdx.fill(-1);
				sword.cells.forEach((sc, k) => {
					swIdx[sc.i] = k;
				});
			}
		}
		// the sword: inked in from the pommel to the tip once the three kanji are drawn, then a glint runs down the blade now and then
		const swT = finT - FIN_SWORD_AT;
		const swOn = finOn && !!sword && swT > 0;
		const glintPos = swT > FIN_SWORD_REVEAL ? ((swT - FIN_SWORD_REVEAL) % 4.2) / 1.1 - 0.15 : -9;
		// the blade slides out of the habaki, point first, once the hilt is inked
		if (finOn && sword && swGeom) {
			const u = clamp((swT / FIN_SWORD_REVEAL - 0.3) / 0.55, 0, 1);
			const e = swT <= 0 ? 1 : 1 - (1 - u) ** 2;
			// sideways on top of the ring first; then it is driven point-down into the pond
			const n = clamp((swT - FIN_SWORD_REVEAL - NAIL_AFTER) / NAIL_TIME, 0, 1);
			if (e !== swDraw || n !== swNail) {
				swDraw = e;
				swNail = n;
				for (const sc of sword.cells) swIdx[sc.i] = -1;
				sword = entenNailed(swGeom, koiHalf(), e, n, cw, ch, cols, rows);
				sword.cells.forEach((sc, k) => {
					swIdx[sc.i] = k;
				});
			}
		}
		return { finOn, swT, swOn, glintPos };
	};

	return {
		paint,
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
