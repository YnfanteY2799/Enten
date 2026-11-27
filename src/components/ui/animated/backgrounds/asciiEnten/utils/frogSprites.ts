import { FROG_PAINT, FROG_SPRITES } from "./frogs.ts";
import { clamp, hash, smoothstep } from "./math.ts";
import type { RGB } from "./types.ts";

import type { Frog } from "./frogs.ts";

/** Frog sprites, cell by cell: a soft dark halo around each (a glow while it has just arrived) and a shadow under a hop. Call `paint` once a frame; the buffers it fills are then read from the returned object. */
export function createFrogSprites(env: { frogs: Array<Frog> }) {
	const { frogs } = env;
	let frogCell = new Int32Array(0);
	let haloK = new Float32Array(0);
	let frogTouched: Array<number> = [];
	const fcTile: Array<readonly [number, number, number]> = [];
	const fcGlyph: Array<string> = [];
	const fcA: Array<number> = [];
	const rgb = (r: number, g: number, b: number) => [clamp(r, 0, 255) | 0, clamp(g, 0, 255) | 0, clamp(b, 0, 255) | 0] as const;
	const paint = (p: { cols: number; rows: number; t: number; cw: number; ch: number }) => {
		const { cols, rows, t, cw, ch } = p;
		// --- frog sprites, cell by cell; a soft dark halo around each (a glow while it has just arrived) and a shadow under a hop
		if (frogCell.length !== cols * rows) {
			frogCell = new Int32Array(cols * rows).fill(-1);
			haloK = new Float32Array(cols * rows).fill(1);
			frogTouched = [];
		}
		for (const k of frogTouched) {
			frogCell[k] = -1;
			haloK[k] = 1;
		}
		frogTouched = [];
		fcTile.length = 0;
		fcGlyph.length = 0;
		fcA.length = 0;
		for (const fr of frogs) {
			const spr = FROG_SPRITES[fr.kind];
			const pt = FROG_PAINT[fr.kind];
			const moving = fr.state !== "sit" && !(fr.state === "out" && fr.wait > 0);
			const hopU = moving ? Math.sin(Math.PI * fr.u) : 0;
			const rs = hopU > 0.2 ? spr.hop : spr.sit;
			const sw = rs[0].length;
			const sh = spr.sit.length;
			const lift = hopU * (fr.state === "hop" ? 24 + Math.hypot(fr.toX - fr.fromX, fr.toY - fr.fromY) * 0.12 : 30);
			const c0 = Math.round(fr.x / cw - sw / 2);
			const r0 = Math.round((fr.y - lift) / ch - sh / 2);
			const puff = fr.croakT >= 0 ? Math.max(0, Math.sin((fr.croakT / 1.3) * Math.PI * 2)) * smoothstep(0, 0.1, fr.croakT) : 0;
			const breathe = 0.92 + 0.08 * Math.sin(t * 2.6 + fr.id * 1.7);
			const eyesOpen = fr.blinkLeft <= 0 && !(fr.state === "out" && fr.wait <= 0 && fr.u > 0.6);
			const bright = 1 + 0.3 * fr.glow;
			const mid = (sw - 1) / 2;
			const mine: Array<number> = [];
			for (let rr = 0; rr < rs.length; rr++)
				for (let cc = 0; cc < sw; cc++) {
					const ch0 = rs[rr][cc];
					if (ch0 === ".") continue;
					const c = c0 + cc;
					const r = r0 + rr;
					if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
					if (hash(fr.id * 977 + rr * 31 + cc) > fr.alpha * 1.02) continue; // dissolves in and out
					const id = r * cols + c;
					let tl: RGB = pt.body;
					let g = "";
					let ga = 0;
					const left = cc < mid;
					if (ch0 === "E") {
						if (eyesOpen) {
							tl = pt.eye;
							g = pt.pupil;
							ga = 0.95;
						} else {
							tl = pt.head;
							g = "-";
							ga = 0.75;
						}
					} else if (ch0 === "H") tl = pt.head;
					else if (ch0 === "M") {
						tl = pt.head;
						g = "_";
						ga = 0.7;
					} else if (ch0 === "L") {
						const throat = Math.abs(cc - mid) <= (fr.kind === "bull" ? 1 : 0.5);
						if (puff > 0.25 && throat) {
							tl = [250, 246, 206];
							g = "O";
							ga = 0.4;
						} else tl = [pt.belly[0] * breathe, pt.belly[1] * breathe, pt.belly[2] * breathe];
					} else if (ch0 === "K") {
						tl = pt.leg;
						g = left ? "(" : ")";
						ga = 0.4;
					} else if (ch0 === "F") {
						tl = pt.foot;
						g = moving ? (left ? "\\" : "/") : "w";
						ga = 0.45;
					} else if (ch0 === "f") {
						tl = pt.foot;
						g = "v";
						ga = 0.45;
					} else if (ch0 === "T") {
						tl = pt.toe;
						g = "o";
						ga = 0.45;
					} else if (ch0 === "W") {
						tl = pt.wart;
						g = "o";
						ga = 0.35;
					} else if (ch0 === "B" && fr.kind === "toad" && hash(id * 7 + 1) < 0.5) {
						g = ".";
						ga = 0.35;
					}
					// light from above: the top rows a touch brighter
					const lk = bright * (1.05 - (0.1 * rr) / rs.length);
					frogCell[id] = fcTile.length;
					fcTile.push(rgb(tl[0] * lk, tl[1] * lk, tl[2] * lk));
					fcGlyph.push(g);
					fcA.push(ga);
					frogTouched.push(id);
					mine.push(id);
				}
			// halo: the cells around the silhouette, darker (or lit while the glow lasts) so it stands off the pad
			const hk = fr.glow > 0.02 ? 1 + 1.1 * fr.glow : 0.42;
			for (const id of mine) {
				const c = id % cols;
				const r = (id - c) / cols;
				for (let dr = -1; dr <= 1; dr++)
					for (let dc = -1; dc <= 1; dc++) {
						const cc = c + dc;
						const r2 = r + dr;
						if (cc < 0 || r2 < 0 || cc >= cols || r2 >= rows) continue;
						const n2 = r2 * cols + cc;
						if (frogCell[n2] >= 0) continue;
						haloK[n2] = hk;
						frogTouched.push(n2);
					}
			}
			if (hopU > 0.05) {
				// a small shadow on the ground under a hop
				const gr = Math.round(fr.y / ch + sh / 2 - 0.5);
				const gw = Math.max(2, sw - 2);
				const gc = Math.round(fr.x / cw - gw / 2);
				for (let q = 0; q < gw; q++) {
					const cc = gc + q;
					if (cc < 0 || gr < 0 || cc >= cols || gr >= rows) continue;
					const n2 = gr * cols + cc;
					if (frogCell[n2] >= 0) continue;
					haloK[n2] = 0.3 + 0.5 * (1 - hopU);
					frogTouched.push(n2);
				}
			}
		}
	};

	return {
		paint,
		get frogCell() {
			return frogCell;
		},
		get haloK() {
			return haloK;
		},
		get fcTile() {
			return fcTile;
		},
		get fcGlyph() {
			return fcGlyph;
		},
		get fcA() {
			return fcA;
		},
	};
}
