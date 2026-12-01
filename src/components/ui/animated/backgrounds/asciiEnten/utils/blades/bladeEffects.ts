/**
 * The blades egg's click effects: a few seconds over the whole screen, each after its blade's powers.
 *   淵天 Enten     — water bursting up off the pond, the three spirit goldfish (Kuro, Aka, Nishiki) sweeping across, Kuro's flying slash
 *   勾罪 Magatsumi — a space-cutting slash, then black liquid spreading from the blade into a field of crimson flowers, black butterflies
 *   飛宗 Tobimune  — Suzaku: a wall of fire (black flames at its root) rising up the screen, crow feathers swirling
 *   枯夜 Koyoi     — Yuri: one instant cut across the screen that splits apart, lily petals falling, clouds of mimosa pollen
 *   刳雲 Kuregumo  — a cloud dragon sweeping across the sky, lightning striking the pond around it
 * `paint` writes glyphs and tiles into an effect buffer (over everything); `post` adds a light wash over the frame.
 */
import { view } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/lightPalette.ts";
import { boltLight, cells, makeBolt, paintBolt, type Bolt } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/companions.ts";
import { fxPut, type FxBuf } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/eggs.ts";
import { clamp, smoothstep } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { BladeEffect, BladeId } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladesEgg.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

/** seconds an effect plays */
export const EFFECT_DUR = 3.2;
/** alpha of an effect's ground cells (the pool, the fire's body): the blades stay on top of these */
export const GROUND = 0.88;

const fract = (x: number) => x - Math.floor(x);
const h1 = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const scale = (c: RGB, m: number): RGB => [c[0] * m, c[1] * m, c[2] * m];
/** a small seeded random, so an effect looks the same every frame */
const seeded = (seed: number) => {
	let s = seed;
	return () => {
		s = (s * 16807 + 11) % 2147483647;
		return s / 2147483647;
	};
};

const KURO: RGB = [34, 34, 44];
const AKA: RGB = [226, 72, 40];
const NISHIKI_W: RGB = [236, 232, 222];
const POOL: RGB = [12, 6, 16];
const FLOWER: RGB = [206, 28, 58];
const FLOWER_LT: RGB = [240, 90, 120];
const FLAME_Y: RGB = [255, 214, 96];
const FLAME_O: RGB = [240, 104, 28];
const FLAME_R: RGB = [130, 24, 10];
const FLAME_K: RGB = [26, 12, 12];
const FEATHER: RGB = [40, 40, 50];
const CUT: RGB = [244, 246, 255];
const PETAL: RGB = [236, 236, 246];
const CLOUD: RGB = [150, 164, 192];

export interface EffectEnv {
	fx: FxBuf;
	glow: Float32Array;
	glowTouched: Array<number>;
	t: number;
	W: number;
	H: number;
	cw: number;
	ch: number;
}

const EDGE_N = 96;

export function createBladeEffects() {
	const edgeR = new Float32Array(EDGE_N);
	/** the lightning of a Kuregumo effect, made once per click */
	const bolts = new Map<number, Array<Bolt>>();

	/** a fish-shaped spirit: an oval body and a fanned tail, `col(along, across)` colours it */
	const spiritFish = (e: EffectEnv, x: number, y: number, hd: number, len: number, a: number, col: (al: number, ac: number) => RGB, edge: number) => {
		const ca = Math.cos(hd);
		const sa = Math.sin(hd);
		const hl = len * 0.32;
		const hg = len * 0.13;
		cells(e.cw, e.ch, x, y, len * 0.62, len * 0.62, (dx, dy, c, r) => {
			const al = dx * ca + dy * sa;
			const ac = -dx * sa + dy * ca;
			const body = (al / hl) ** 2 + (ac / (hg * (al > 0 ? 1 : 0.85))) ** 2 <= 1;
			const tl = -al - hl * 0.8;
			const tail = tl > 0 && tl < len * 0.3 && Math.abs(ac) < tl * 1.1 + hg * 0.2;
			if (!body && !tail) return;
			const eye = body && al > hl * 0.55 && Math.abs(Math.abs(ac) - hg * 0.4) < hg * 0.3;
			// a pale rim, so even the black one shows on the dark water
			const rim = body ? (al / hl) ** 2 + (ac / (hg * (al > 0 ? 1 : 0.85))) ** 2 > 0.6 : Math.abs(ac) > tl * 1.1 + hg * 0.2 - e.ch * 0.6;
			const base = col(al / hl, ac / hg);
			const tile = rim ? mix(base, [200, 220, 240], 0.35) : scale(base, body ? 1 : 0.8);
			fxPut(e.fx, c, r, eye ? "o" : tail ? "~" : rim ? "=" : "%", eye ? 24 : edge, a, tile, true);
		});
	};

	const enten = (e: EffectEnv, fxE: BladeEffect, u: number, k: number) => {
		const { W, H } = e;
		const tau = u * EFFECT_DUR;
		// water bursting up off the pond round the blade, and falling back
		for (let j = 0; j < 150; j++) {
			const ang = h1(j + fxE.t0) * Math.PI * 2;
			const v = 180 + h1(j * 3.1 + fxE.t0) * 620;
			const d = v * tau * (1 - tau * 0.18);
			const lift = 260 * Math.sin(Math.min(1, tau / 2.4) * Math.PI) * h1(j * 7.7);
			const x = fxE.x + Math.cos(ang) * d;
			const y = fxE.y + Math.sin(ang) * d * 0.55 - lift;
			const big = h1(j * 5.3) > 0.55;
			fxPut(
				e.fx,
				Math.floor(x / e.cw),
				Math.floor(y / e.ch),
				big ? "o" : j % 3 ? "·" : "'",
				big ? 26 : 20,
				k * (1 - u * 0.6),
				big ? [60, 140, 190] : null,
				true,
			);
		}
		// the three spirit goldfish, sweeping across in turn
		const fish: Array<{ col: (al: number, ac: number) => RGB; edge: number }> = [
			{ col: () => KURO, edge: 26 },
			{ col: (al) => mix(AKA, [255, 180, 120], clamp(al * 0.4, 0, 0.5)), edge: 22 },
			{
				col: (al, ac) =>
					h1(Math.floor(al * 3) * 7 + Math.floor(ac * 2) * 13) > 0.62 ? AKA : h1(Math.floor(al * 3) * 3 + Math.floor(ac * 2)) > 0.85 ? KURO : NISHIKI_W,
				edge: 24,
			},
		];
		fish.forEach((f, j) => {
			const s = (u - j * 0.1) / 0.75;
			if (s <= 0 || s >= 1) return;
			const dir = j % 2 ? -1 : 1;
			const xAt = (q: number) => (dir > 0 ? -0.15 + 1.3 * q : 1.15 - 1.3 * q) * W;
			const yAt = (q: number) => H * (0.28 + 0.22 * j) + Math.sin(q * Math.PI * 2 + j * 2) * H * 0.1;
			const x = xAt(s);
			const y = yAt(s);
			const hd = Math.atan2(yAt(s + 0.01) - y, xAt(s + 0.01) - x);
			spiritFish(e, x, y, hd, clamp(W * 0.2, 170, 300), k * Math.sin(s * Math.PI) ** 0.4, f.col, f.edge);
		});
		// Kuro's flying slash: a crescent sweeping over the pond
		const sl = (u - 0.5) / 0.3;
		if (sl > 0 && sl < 1) {
			const R = Math.max(W, H) * 0.42;
			const cx = W * 0.5;
			const cy = H * 1.05;
			const a0 = Math.PI * (1.1 + 0.8 * sl);
			for (let q = 0; q < 60; q++) {
				const th = a0 - q * 0.012;
				const x = cx + Math.cos(th) * R;
				const y = cy + Math.sin(th) * R * 0.8;
				const fade = (1 - q / 60) * Math.sin(sl * Math.PI);
				fxPut(e.fx, Math.floor(x / e.cw), Math.floor(y / e.ch), q < 6 ? "*" : "~", 26, k * fade, q < 30 ? scale(CUT, 0.9 * fade) : null, true);
			}
		}
	};

	const magatsumi = (e: EffectEnv, fxE: BladeEffect, u: number, k: number) => {
		const { W, H, t, cw, ch } = e;
		// the Butterfly: one cut across space, there and gone
		if (u < 0.14) {
			const y = fxE.y - H * 0.18;
			const a = k * (1 - u / 0.14);
			for (let c = 0; c < e.fx.cols; c++) fxPut(e.fx, c, Math.floor(y / ch), "-", 26, a, scale(CUT, a), true);
		}
		// black liquid spreading out from the blade (flattened, it lies on the water), then drawing back
		const maxR = Math.max(W, H) * 0.42;
		const R = maxR * smoothstep(0.05, 0.45, u) * (1 - 0.8 * smoothstep(0.72, 1, u));
		if (R > 4) {
			// its ragged edge, by angle (worked out once a frame, not per cell)
			for (let q = 0; q < EDGE_N; q++) {
				const th = (q / EDGE_N) * Math.PI * 2 - Math.PI;
				edgeR[q] = R * (1 + 0.16 * Math.sin(th * 5 + t * 0.8) + 0.08 * Math.sin(th * 11 - t * 1.6));
			}
			const gT = Math.floor(t * 3);
			cells(cw, ch, fxE.x, fxE.y, R * 1.3, R * 0.8, (dx, dy, c, r) => {
				const yy = dy / 0.6;
				const r2 = dx * dx + yy * yy;
				if (r2 > R * R * 1.5) return;
				const edge = edgeR[((Math.floor(((Math.atan2(yy, dx) + Math.PI) / (Math.PI * 2)) * EDGE_N) % EDGE_N) + EDGE_N) % EDGE_N];
				if (r2 > edge * edge) return;
				const rim = r2 > edge * edge * 0.81;
				const gl = !rim && ((c * 13 + r * 7 + gT) * 2654435761) % 1000 > 930;
				fxPut(e.fx, c, r, rim ? "o" : gl ? "~" : " ", rim ? 10 : 27, k * GROUND, POOL);
			});
		}
		// crimson flowers opening wherever it has spread
		for (let j = 0; j < 90; j++) {
			const th = h1(j * 3.3 + 1) * Math.PI * 2;
			const rr = Math.sqrt(h1(j * 5.1 + 2)) * maxR * 0.95;
			const x = fxE.x + Math.cos(th) * rr;
			const y = fxE.y + Math.sin(th) * rr * 0.6;
			const reach = Math.hypot(Math.cos(th) * rr, Math.sin(th) * rr);
			const bloom = clamp((R - reach) / 80, 0, 1) * clamp((u - 0.2) * 4, 0, 1);
			if (bloom <= 0.05) continue;
			const c0 = Math.floor(x / cw);
			const r0 = Math.floor(y / ch);
			// a spider lily: a crimson head, its long stamens curling up, a stem
			const pc = h1(j) > 0.5 ? FLOWER_LT : FLOWER;
			fxPut(e.fx, c0, r0, "@", 12, k * bloom, scale(FLOWER, 0.75 + 0.25 * bloom), true);
			fxPut(e.fx, c0, r0 + 1, "|", 29, k * bloom * 0.8, null, true);
			if (bloom > 0.4) {
				const pa = k * Math.min(1, (bloom - 0.4) * 2.5);
				fxPut(e.fx, c0 - 1, r0, "(", 9, pa, scale(pc, 0.85), true);
				fxPut(e.fx, c0 + 1, r0, ")", 9, pa, scale(pc, 0.85), true);
				fxPut(e.fx, c0 - 1, r0 - 1, "\\", 8, pa, null, true);
				fxPut(e.fx, c0, r0 - 1, "'", 8, pa, null, true);
				fxPut(e.fx, c0 + 1, r0 - 1, "/", 8, pa, null, true);
			}
		}
		// black butterflies lifting off the pool
		for (let j = 0; j < 22; j++) {
			const s = u - 0.25 - h1(j * 9.1) * 0.25;
			if (s <= 0) continue;
			const th = h1(j * 4.7) * Math.PI * 2;
			const d = s * EFFECT_DUR * (90 + h1(j * 2.3) * 120);
			const x = fxE.x + Math.cos(th) * d + Math.sin(t * 3 + j) * 18;
			const y = fxE.y + Math.sin(th) * d * 0.6 - s * EFFECT_DUR * 70 + Math.sin(t * 5 + j) * 8;
			const open = Math.abs(Math.cos(t * 9 + j)) > 0.4;
			const c0 = Math.floor(x / cw);
			const r0 = Math.floor(y / ch);
			const a = k * Math.min(1, s * 5);
			fxPut(e.fx, c0, r0, "|", 8, a, [10, 4, 14], true);
			fxPut(e.fx, c0 - 1, r0, open ? "}" : ")", 10, a, [44, 16, 62], true);
			fxPut(e.fx, c0 + 1, r0, open ? "{" : "(", 10, a, [44, 16, 62], true);
			if (open) {
				fxPut(e.fx, c0 - 1, r0 - 1, "\\", 10, a * 0.9, null, true);
				fxPut(e.fx, c0 + 1, r0 - 1, "/", 10, a * 0.9, null, true);
			}
		}
	};

	const tobimune = (e: EffectEnv, fxE: BladeEffect, u: number, k: number) => {
		const { W, H, t, cw, ch } = e;
		const cols = e.fx.cols;
		const rows = e.fx.rows;
		// Suzaku: a wall of fire rising up the screen, black flames at its root
		const hf = H * 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.7;
		if (hf > 4) {
			for (let c = 0; c < cols; c++) {
				const x = c * cw;
				// tongues of flame: a few slow waves and a ragged flicker per column
				const n = clamp(
					0.5 +
						0.18 * Math.sin(x * 0.013 + t * 2.1) +
						0.14 * Math.sin(x * 0.037 - t * 3.7 + 1) +
						0.1 * Math.sin(x * 0.091 + t * 6.3) +
						0.16 * (h1(c * 7 + Math.floor(t * 9)) - 0.5),
					0.15,
					1,
				);
				const top = H - hf * n;
				for (let r = Math.max(0, Math.floor(top / ch)); r < rows; r++) {
					const d = (r * ch - top) / Math.max(1, hf * n); // 0 at the flame tips .. 1 at the bottom
					const flick = h1(c * 31 + r * 17 + Math.floor(t * 12));
					if (d > 0.45 && flick < 0.55) continue; // below the front it thins to embers
					// Suzaku's black flames lick up through the fire here and there
					const black = h1(Math.floor(c / 3) * 13 + Math.floor(t * 2)) > 0.8 && d < 0.3;
					const col = black
						? FLAME_K
						: d < 0.12
							? mix(FLAME_Y, FLAME_O, d / 0.12)
							: d < 0.35
								? mix(FLAME_O, FLAME_R, (d - 0.12) / 0.23)
								: mix(FLAME_R, FLAME_K, clamp((d - 0.35) / 0.3, 0, 1));
					const g = d < 0.12 ? (flick < 0.5 ? "^" : "'") : d < 0.35 ? "*" : flick < 0.8 ? " " : "^";
					fxPut(e.fx, c, r, g, d < 0.2 ? 17 : d < 0.4 ? 16 : 21, k * (d < 0.2 ? 0.95 : GROUND * (d < 0.45 ? 1 : 0.8)), scale(col, 0.85 + 0.3 * flick));
				}
			}
		}
		// crow feathers swirling up through it
		for (let j = 0; j < 44; j++) {
			const th = h1(j * 2.9) * Math.PI * 2 + u * 5 * (j % 2 ? 1 : -1);
			const rr = (0.15 + h1(j * 6.1) * 0.5) * Math.max(W, H) * (0.4 + u);
			const x = fxE.x + Math.cos(th) * rr;
			const y = fxE.y - u * H * 0.5 + Math.sin(th) * rr * 0.5;
			const g = ["/", "\\", "(", ")"][Math.floor(fract(th / Math.PI) * 4)];
			const c0 = Math.floor(x / cw);
			const r0 = Math.floor(y / ch);
			fxPut(e.fx, c0, r0, g, 26, k * 0.95, FEATHER, true);
			fxPut(e.fx, c0 + (Math.cos(th) > 0 ? 1 : -1), r0, g, 14, k * 0.8, scale(FEATHER, 0.7), true);
		}
	};

	const koyoi = (e: EffectEnv, fxE: BladeEffect, u: number, k: number) => {
		const { W, H, t, cw, ch } = e;
		// Yuri: a single cut across the whole screen, that then comes apart
		if (u < 0.45) {
			const ang = -0.42;
			const ux = Math.cos(ang);
			const uy = Math.sin(ang);
			const gap = Math.max(0, u - 0.08) * 120;
			const a = k * (u < 0.08 ? 1 : 1 - (u - 0.08) / 0.37);
			const L = Math.hypot(W, H);
			for (let q = -L; q < L; q += cw * 0.7) {
				for (const sgn of gap > 1 ? [-1, 1] : [0]) {
					const x = fxE.x + ux * q - uy * gap * sgn;
					const y = fxE.y - H * 0.25 + uy * q + ux * gap * sgn;
					fxPut(e.fx, Math.floor(x / cw), Math.floor(y / ch), "/", 26, a, scale(CUT, a), true);
					fxPut(e.fx, Math.floor(x / cw) + 1, Math.floor(y / ch), "/", 18, a * 0.7, scale(CUT, a * 0.55), true);
				}
			}
		}
		// lily petals falling all over
		for (let j = 0; j < 60; j++) {
			const x0 = h1(j * 1.7) * W;
			const y0 = h1(j * 2.9) * H * 0.9 - H * 0.2;
			const v = 60 + h1(j * 4.3) * 80;
			const s = u - 0.08 - h1(j * 8.3) * 0.15;
			if (s <= 0) continue;
			const x = x0 + Math.sin(t * 1.4 + j) * 26;
			const y = y0 + s * EFFECT_DUR * v;
			const a = k * Math.min(1, s * 6);
			const c0 = Math.floor(x / cw);
			const r0 = Math.floor(y / ch);
			const flip = Math.sin(t * 3 + j) > 0;
			fxPut(e.fx, c0, r0, flip ? "(" : ")", 9, a, PETAL, true);
			fxPut(e.fx, c0 + 1, r0, flip ? ")" : "(", 9, a * 0.85, scale(PETAL, 0.8), true);
		}
		// mimosa pollen, in soft clouds
		for (let p = 0; p < 4; p++) {
			const cx = W * (0.2 + 0.2 * p + 0.06 * Math.sin(p * 3));
			const cy = H * (0.35 + 0.25 * h1(p * 9.7));
			const s = clamp((u - 0.2 - p * 0.08) / 0.6, 0, 1);
			if (s <= 0) continue;
			const R = 40 + s * 110;
			for (let j = 0; j < 22; j++) {
				const th = h1(j * 3.7 + p) * Math.PI * 2 + t * 0.3;
				const rr = Math.sqrt(h1(j * 5.9 + p)) * R;
				const pa = k * Math.sin(s * Math.PI);
				fxPut(
					e.fx,
					Math.floor((cx + Math.cos(th) * rr) / cw),
					Math.floor((cy + Math.sin(th) * rr * 0.7) / ch),
					j % 3 ? "·" : "*",
					19,
					pa,
					j % 4 ? null : [120, 100, 20],
					true,
				);
			}
		}
	};

	const kuregumo = (e: EffectEnv, fxE: BladeEffect, u: number, k: number) => {
		const { W, H, t, cw, ch } = e;
		// a cloud dragon sweeping across the sky: a long body of cloud, its head leading
		const N = 28;
		const head = u * 1.5 - 0.15;
		const pathX = (s: number) => (-0.2 + 1.4 * s) * W;
		const pathY = (s: number) => H * 0.32 + Math.sin(s * 9 + 1) * H * 0.17;
		for (let j = N - 1; j >= 0; j--) {
			const s = head - j * 0.022;
			if (s < -0.1 || s > 1.1) continue;
			const x = pathX(s);
			const y = pathY(s);
			const R = (j === 0 ? 50 : 44 * (1 - j / (N + 8))) + 5 * Math.sin(t * 4 + j);
			cells(cw, ch, x, y, R, R * 0.8, (dx, dy, c, r) => {
				const d = Math.hypot(dx / R, dy / (R * 0.8));
				if (d > 1) return;
				const sh = 0.6 + 0.5 * (1 - d) + 0.1 * Math.sin(c * 1.3 + r * 2.1 + t * 3);
				// scales along the back, a pale belly, puffs at the edge
				const spine = dy < -R * 0.55 && j % 2 === 0;
				const g = spine ? "^" : d > 0.78 ? (h1(c + r * 7) > 0.5 ? "@" : "o") : dy > R * 0.3 ? "~" : (c + r + j) % 2 ? "%" : "8";
				fxPut(e.fx, c, r, g, spine ? 26 : d > 0.78 ? 30 : 6, k * 0.95, scale(spine ? [210, 222, 245] : dy > R * 0.3 ? [190, 202, 222] : CLOUD, sh), true);
			});
			if (j === 0) {
				// the head: an eye, and horns trailing back
				const hd = Math.atan2(pathY(s + 0.01) - y, pathX(s + 0.01) - x);
				const ex = x + Math.cos(hd) * 14 - Math.sin(hd) * 8;
				const ey = y + Math.sin(hd) * 14 + Math.cos(hd) * 8;
				fxPut(e.fx, Math.floor(ex / cw), Math.floor(ey / ch), "*", 4, k, [230, 240, 255], true);
				for (let q = 1; q < 6; q++) {
					for (const sg of [-1, 1]) {
						const hx = x - Math.cos(hd) * q * 9 + Math.sin(hd) * sg * (22 + q * 4);
						const hy = y - Math.sin(hd) * q * 9 - Math.cos(hd) * sg * (22 + q * 4);
						fxPut(e.fx, Math.floor(hx / cw), Math.floor(hy / ch), "/", 30, k * (1 - q / 7), null, true);
					}
				}
			}
		}
		// lightning out of the storm, striking the pond
		let list = bolts.get(fxE.t0);
		if (!list) {
			const rnd = seeded(Math.floor(fxE.t0 * 1000) + 7);
			list = [0.12, 0.3, 0.46, 0.62, 0.78].map((when, q) => {
				const s = clamp(when * 1.5 - 0.15, 0, 1);
				const x0 = pathX(s);
				const y0 = pathY(s) + 20;
				const x1 = q === 0 ? fxE.x : W * (0.1 + rnd() * 0.8);
				const y1 = q === 0 ? fxE.y : H * (0.6 + rnd() * 0.35);
				return makeBolt(x0, y0, x1, y1, fxE.t0 + when * EFFECT_DUR, rnd);
			});
			bolts.set(fxE.t0, list);
		}
		for (const bo of list) {
			const bk = t >= bo.t0 ? boltLight(t - bo.t0) : 0;
			if (bk > 0) paintBolt(e.fx, e.glow, e.glowTouched, bo, bk * k, cw, ch);
		}
	};

	const painters: Record<BladeId, (e: EffectEnv, fxE: BladeEffect, u: number, k: number) => void> = { enten, magatsumi, tobimune, koyoi, kuregumo };

	/** 0..1 how strongly an effect shows at `u` (0..1 through it) */
	const envelope = (u: number) => smoothstep(0, 0.08, u) * (1 - smoothstep(0.8, 1, u));

	const paint = (e: EffectEnv, list: ReadonlyArray<BladeEffect>) => {
		for (const fxE of list) {
			const u = (e.t - fxE.t0) / EFFECT_DUR;
			if (u < 0 || u >= 1) continue;
			painters[fxE.id](e, fxE, u, envelope(u));
		}
		for (const key of bolts.keys()) if (!list.some((f) => f.t0 === key)) bolts.delete(key);
	};

	/** washes over the finished frame: each effect lights (or darkens) the whole pond a little */
	const WASH: Record<BladeId, { rgb: string; a: number; add: boolean }> = {
		enten: { rgb: "40,150,190", a: 0.12, add: true },
		magatsumi: { rgb: "18,0,28", a: 0.28, add: false },
		tobimune: { rgb: "255,110,30", a: 0.14, add: true },
		koyoi: { rgb: "70,100,180", a: 0.13, add: true },
		kuregumo: { rgb: "14,18,40", a: 0.3, add: false },
	};
	const post = (ctx: CanvasRenderingContext2D, W: number, H: number, t: number, list: ReadonlyArray<BladeEffect>) => {
		for (const fxE of list) {
			const u = (t - fxE.t0) / EFFECT_DUR;
			if (u < 0 || u >= 1) continue;
			const w = WASH[fxE.id];
			const k = envelope(u);
			ctx.globalCompositeOperation = w.add ? (view.light ? "multiply" : "lighter") : "source-over";
			ctx.fillStyle = `rgba(${w.rgb},${w.a * k * (view.light && !w.add ? 0.5 : 1)})`;
			ctx.fillRect(0, 0, W, H);
			if (fxE.id === "kuregumo") {
				// each strike flashes the sky
				const list2 = bolts.get(fxE.t0) ?? [];
				let fl = 0;
				for (const bo of list2) if (t >= bo.t0) fl = Math.max(fl, boltLight(t - bo.t0));
				if (fl > 0) {
					ctx.globalCompositeOperation = view.light ? "source-over" : "lighter";
					ctx.fillStyle = view.light ? `rgba(255,255,255,${0.22 * fl * k})` : `rgba(150,170,255,${0.16 * fl * k})`;
					ctx.fillRect(0, 0, W, H);
				}
			}
		}
		ctx.globalCompositeOperation = "source-over";
	};

	return { paint, post };
}
