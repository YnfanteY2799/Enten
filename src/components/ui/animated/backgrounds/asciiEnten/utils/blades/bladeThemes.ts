import { fxPut, clearFx, makeFxBuf } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/eggs.ts";
import type { FxBuf } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/eggs.ts";
import { K_CATTAIL, K_CENTER, K_LILY, K_MOSS, K_ROCK } from "@/components/ui/animated/backgrounds/asciiEnten/utils/decorConsts.ts";
import type { BladeId, BladesEgg, BladeSlot } from "./bladesEgg.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";
import { layoutBladeAt, markNailed } from "./bladeArt.ts";
import type { SwordLayout } from "./bladeArt.ts";
import { createBladeEffects } from "./bladeEffects.ts";
import { boltLight, paintBolt, paintButterfly, paintCloud, paintLily } from "@/components/ui/animated/backgrounds/asciiEnten/utils/companions.ts";
import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";

/**
 * The pond themed after a blade (three clicks in a row on it in the blades egg): the decorations take on the blade's
 * colours and a few of its things drift about. The weights cross-fade, so a theme eases in, out, or into another.
 *   淵天 Enten     — teal pads, goldfish-coloured flowers, sparkling water drops
 *   勾罪 Magatsumi — dark pads, a field of crimson flowers, small black butterflies
 *   飛宗 Tobimune  — ashen pads, flame-coloured flowers, embers rising
 *   枯夜 Koyoi     — moonlit pads, white lilies, petals and pollen on the water
 *   刳雲 Kuregumo  — frosted pads, pale ice-blue flowers, mist and the odd ice glint
 */

export const THEMED_KINDS = [K_ROCK, K_CATTAIL, K_LILY, K_CENTER, K_MOSS] as const;

interface BladeTheme {
	/** decoration tints by kind (multipliers, like DECOR_TINT) */
	tint: Record<(typeof THEMED_KINDS)[number], RGB>;
	/** flower petals: [for pink / lavender flowers, for yellow / white ones] */
	petals: readonly [RGB, RGB];
	/** a faint wash over the frame */
	wash: { rgb: readonly [number, number, number]; a: number; add: boolean };
}

export const THEMES: Record<BladeId, BladeTheme> = {
	enten: {
		tint: {
			[K_ROCK]: [0.75, 0.88, 0.95],
			[K_CATTAIL]: [0.7, 0.82, 0.86],
			[K_LILY]: [0.32, 0.86, 0.8],
			[K_CENTER]: [1.0, 0.95, 0.7],
			[K_MOSS]: [0.38, 0.8, 0.76],
		},
		petals: [
			[1.0, 0.42, 0.22],
			[1.0, 0.84, 0.5],
		],
		wash: { rgb: [30, 120, 150], a: 0.05, add: true },
	},
	magatsumi: {
		tint: {
			[K_ROCK]: [0.52, 0.46, 0.58],
			[K_CATTAIL]: [0.5, 0.3, 0.42],
			[K_LILY]: [0.34, 0.3, 0.42],
			[K_CENTER]: [1.0, 0.8, 0.36],
			[K_MOSS]: [0.4, 0.3, 0.46],
		},
		petals: [
			[1.0, 0.14, 0.24],
			[0.96, 0.38, 0.52],
		],
		wash: { rgb: [16, 0, 24], a: 0.12, add: false },
	},
	tobimune: {
		tint: {
			[K_ROCK]: [0.46, 0.43, 0.41],
			[K_CATTAIL]: [0.92, 0.42, 0.2],
			[K_LILY]: [0.52, 0.5, 0.46],
			[K_CENTER]: [1.0, 0.95, 0.6],
			[K_MOSS]: [0.6, 0.42, 0.26],
		},
		petals: [
			[1.0, 0.48, 0.14],
			[1.0, 0.8, 0.3],
		],
		wash: { rgb: [255, 100, 30], a: 0.05, add: true },
	},
	koyoi: {
		tint: {
			[K_ROCK]: [0.66, 0.72, 0.92],
			[K_CATTAIL]: [0.6, 0.66, 0.86],
			[K_LILY]: [0.34, 0.56, 0.78],
			[K_CENTER]: [1.0, 0.9, 0.3],
			[K_MOSS]: [0.4, 0.56, 0.78],
		},
		petals: [
			[1.0, 1.0, 1.0],
			[0.98, 0.92, 0.55],
		],
		wash: { rgb: [50, 80, 160], a: 0.06, add: true },
	},
	kuregumo: {
		tint: {
			[K_ROCK]: [0.8, 0.86, 0.96],
			[K_CATTAIL]: [0.6, 0.7, 0.82],
			[K_LILY]: [0.6, 0.76, 0.88],
			[K_CENTER]: [0.9, 0.96, 1.0],
			[K_MOSS]: [0.56, 0.7, 0.82],
		},
		petals: [
			[0.7, 0.92, 1.0],
			[0.86, 0.88, 1.0],
		],
		wash: { rgb: [10, 16, 36], a: 0.14, add: false },
	},
};

const IDS: ReadonlyArray<BladeId> = ["enten", "magatsumi", "tobimune", "koyoi", "kuregumo"];

/** the weighted mix of the themes in play, refilled each frame (no allocation in the cell pass) */
export interface ThemeMix {
	/** 0..1 how themed the pond is */
	k: number;
	tint: Record<number, RGB>;
	petals: [RGB, RGB];
}
export function makeThemeMix(): ThemeMix {
	const tint: Record<number, RGB> = {};
	for (const kind of THEMED_KINDS) tint[kind] = [1, 1, 1];
	return {
		k: 0,
		tint,
		petals: [
			[1, 1, 1],
			[1, 1, 1],
		],
	};
}
export function fillThemeMix(m: ThemeMix, w: Readonly<Record<BladeId, number>>) {
	let sum = 0;
	for (const id of IDS) sum += w[id];
	m.k = Math.min(1, sum);
	if (sum <= 0) return;
	const add = (dst: RGB, src: RGB, f: number, first: boolean) => {
		for (let q = 0; q < 3; q++) dst[q] = (first ? 0 : dst[q]) + src[q] * f;
	};
	let first = true;
	for (const id of IDS) {
		if (w[id] <= 0) continue;
		const f = w[id] / sum;
		const th = THEMES[id];
		for (const kind of THEMED_KINDS) add(m.tint[kind], th.tint[kind], f, first);
		add(m.petals[0], th.petals[0], f, first);
		add(m.petals[1], th.petals[1], f, first);
		first = false;
	}
}

const fract = (x: number) => x - Math.floor(x);
const h1 = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);

/** the themes' small things drifting about the pond (under the fish), each faded by its weight */
export function paintThemeProps(fx: FxBuf, w: Readonly<Record<BladeId, number>>, t: number, W: number, H: number, cw: number, ch: number) {
	const put = (x: number, y: number, g: string, ink: number, a: number, tile?: RGB) => fxPut(fx, Math.floor(x / cw), Math.floor(y / ch), g, ink, a, tile);
	const n = Math.round(Math.min(40, (W * H) / 26000));
	if (w.enten > 0.02) {
		// drops glinting on the water
		for (let j = 0; j < n; j++) {
			const tw = Math.sin(t * (1.5 + h1(j) * 2) + j * 3);
			if (tw < 0.6) continue;
			put(h1(j * 2.1) * W, h1(j * 3.7) * H, tw > 0.92 ? "*" : "o", 20, w.enten * (tw - 0.5) * 1.4);
		}
	}
	if (w.magatsumi > 0.02) {
		// small black butterflies wandering over the flowers
		for (let j = 0; j < Math.ceil(n / 3); j++) {
			const x = (h1(j * 1.3) * W + t * (12 + h1(j) * 16) * (j % 2 ? 1 : -1) + Math.sin(t * 0.9 + j) * 40 + W * 4) % W;
			const y = h1(j * 4.1) * H + Math.sin(t * 1.3 + j * 2) * 24;
			const open = Math.abs(Math.cos(t * 8 + j)) > 0.4;
			put(x, y, open ? "W" : "V", 10, w.magatsumi * 0.9, [16, 8, 22]);
		}
	}
	if (w.tobimune > 0.02) {
		// embers rising off the pond
		for (let j = 0; j < n; j++) {
			const period = 4 + h1(j) * 4;
			const u = fract(t / period + h1(j * 5.3));
			const x = h1(j * 2.7 + Math.floor(t / period + h1(j * 5.3))) * W + Math.sin(u * 6 + j) * 14;
			const y = H * (0.3 + 0.7 * h1(j * 9.1)) - u * 120;
			put(x, y, u < 0.5 ? "*" : "'", u < 0.4 ? 16 : 21, w.tobimune * Math.sin(u * Math.PI) * 0.9);
		}
	}
	if (w.koyoi > 0.02) {
		// lily petals floating on the water, and pollen drifting
		for (let j = 0; j < Math.ceil(n / 2); j++) {
			const x = (h1(j * 1.9) * W + t * 6 + W) % W;
			const y = h1(j * 3.3) * H + Math.sin(t * 0.6 + j) * 4;
			put(x, y, j % 2 ? "(" : ")", 26, w.koyoi * 0.8, [214, 214, 226]);
		}
		for (let j = 0; j < n; j++) {
			const x = (h1(j * 6.1) * W + t * 10 + Math.sin(t * 0.7 + j) * 20) % W;
			put(x, h1(j * 7.7) * H + Math.sin(t + j) * 10, "·", 19, w.koyoi * 0.7);
		}
	}
	if (w.kuregumo > 0.02) {
		// low mist drifting across, and now and then a glint of ice
		for (let j = 0; j < Math.ceil(n / 2); j++) {
			const y = h1(j * 2.3) * H;
			const x0 = ((h1(j * 5.7) * W + t * (14 + h1(j) * 10)) % (W + 200)) - 100;
			for (let q = 0; q < 6; q++) put(x0 + q * cw, y + Math.sin(q * 0.9 + t + j) * 3, "~", 6, w.kuregumo * 0.55 * Math.sin(((q + 0.5) / 6) * Math.PI));
		}
		for (let j = 0; j < n; j++) {
			const tw = Math.sin(t * 2.2 + j * 5.1);
			if (tw > 0.85) put(h1(j * 8.3) * W, h1(j * 9.9) * H, "*", 5, w.kuregumo * (tw - 0.8) * 4);
		}
	}
}

export const themeWash = (id: BladeId) => THEMES[id].wash;

/**
 * Paints the blades egg into effect buffers each frame: the five blades inking in (hilt first, then the blade
 * sliding out), nailed into the pond (the point under the water dim and blue, a shadow on the water), with a glint
 * and a small motif of their own, the companions (butterfly, storm cloud, lily), the lightning with its glow and the
 * theme's drifting things. The cell pass reads `fx` (over everything but the birds), `efx` (the click effects, over
 * everything) and `glow` (brightens the cells near a strike, darkens them in a blade's shadow); `entries` are where the
 * blades enter the water (for their ripple rings) and `post` washes the finished frame.
 */

/** seconds for a blade to ink in: the hilt, then the blade sliding out of the habaki */
export const BLADE_REVEAL = 2.4;

export function createBladesInk(env: { blades: BladesEgg }) {
	const { blades } = env;
	let fx = makeFxBuf(0, 0);
	let efx = makeFxBuf(0, 0);
	const effects = createBladeEffects();
	/** where each blade enters the water, and how far it has inked in (for the ripple rings) */
	const entries: Array<{ x: number; y: number; k: number }> = [];
	let glow = new Float32Array(0);
	const glowTouched: Array<number> = [];
	/** the strike's light, added over the finished frame */
	let flash: { x: number; y: number; k: number } | null = null;
	const cache = new Map<BladeId, { key: string; sw: SwordLayout }>();

	/** one blade's cells, re-laid-out only while it is sliding out (or after a resize) */
	const layout = (s: BladeSlot, draw: number, cw: number, ch: number, cols: number, rows: number) => {
		const key = `${cols}|${rows}|${Math.round(s.cx)}|${Math.round(s.cy)}|${Math.round(s.L)}|${draw}`;
		const hit = cache.get(s.id);
		if (hit && hit.key === key) return hit.sw;
		const sw = layoutBladeAt(s.profile, s.cx, s.cy, s.angle, s.L, draw, cw, ch, cols, rows, s.side);
		markNailed(sw, s.L, s.angle, s.cx, s.cy);
		cache.set(s.id, { key, sw });
		return sw;
	};

	/** a blade's own motif, drifting off it: spirit wisps, embers, petals, sparks */
	const motif = (s: BladeSlot, sw: SwordLayout, t: number, k: number, cw: number, ch: number) => {
		const put = (x: number, y: number, g: string, ink: number, a: number) => fxPut(fx, Math.floor(x / cw), Math.floor(y / ch), g, ink, a);
		const n = s.id === "koyoi" ? 7 : 9;
		for (let j = 0; j < n; j++) {
			const seed = j * 7.31 + s.L;
			const period = 2.6 + h1(seed) * 2.2;
			const u = fract(t / period + h1(seed + 1));
			const along = sw.bladeFrom + (1 - sw.bladeFrom) * (0.08 + 0.84 * h1(seed + 2 + Math.floor(t / period)));
			const life = Math.sin(u * Math.PI) * k;
			if (s.id === "magatsumi") {
				// dark spirit energy rising off the blade
				const [x, y] = sw.at(along, sw.hT * (h1(seed + 3) - 0.5) * 2);
				put(x + Math.sin(u * 6 + j) * 10, y - u * 70, u < 0.5 ? "~" : "'", 10, life * 0.55);
			} else if (s.id === "tobimune") {
				// embers along the edge (Suzaku)
				const [x, y] = sw.edgeAt((along - sw.bladeFrom) / (1 - sw.bladeFrom));
				put(x + sw.outX * u * 40, y + sw.outY * u * 40 - u * 26, u < 0.4 ? "*" : "'", u < 0.5 ? 16 : 21, life * 0.75);
			} else if (s.id === "koyoi") {
				// petals of spirit energy drifting away
				const [x, y] = sw.at(along, sw.hT * 2.2 * (h1(seed + 4) - 0.5));
				put(x + u * 60 * (h1(seed + 5) < 0.5 ? -1 : 1), y + u * 30 + Math.sin(u * 5) * 8, "%", 9, life * 0.6);
			} else if (s.id === "kuregumo") {
				// sparks crackling along the blade, strongest just after a strike
				const bo = blades.bolt;
				const hot = bo ? boltLight(t - bo.t0) : 0;
				if (h1(seed + Math.floor(t * 9)) > 0.75 - hot * 0.5) {
					const [x, y] = sw.at(along, (h1(seed + Math.floor(t * 11)) - 0.5) * sw.hT * 2.6);
					put(x, y, h1(seed * 3 + Math.floor(t * 13)) < 0.5 ? "+" : "*", 4, k * (0.4 + 0.6 * hot));
				}
			}
		}
	};

	const paint = (p: { cols: number; rows: number; t: number; cw: number; ch: number; W: number; feather: Float32Array }) => {
		const { cols, rows, t, cw, ch, W, feather } = p;
		if (fx.cols !== cols || fx.rows !== rows) {
			fx = makeFxBuf(cols, rows);
			efx = makeFxBuf(cols, rows);
			glow = new Float32Array(cols * rows);
			glowTouched.length = 0;
		} else {
			clearFx(fx);
			clearFx(efx);
		}
		entries.length = 0;
		for (const i of glowTouched) glow[i] = 0;
		glowTouched.length = 0;
		const bt = blades.bladeT;
		const vis = blades.vis;
		const on = bt >= 0 && vis > 0.01;
		if (on) {
			blades.slots().forEach((s, si) => {
				const rt0 = bt - s.delay;
				if (rt0 <= 0) return;
				const u = clamp((rt0 / BLADE_REVEAL - 0.3) / 0.55, 0, 1);
				const sw = layout(s, 1 - (1 - u) ** 2, cw, ch, cols, rows);
				const sub = sw.sub ?? 2;
				// a glint runs down each blade now and then, the five out of step
				const gp = rt0 > BLADE_REVEAL ? ((rt0 - BLADE_REVEAL + si * 1.7) % 5.2) / 1.3 - 0.15 : -9;
				for (const sc of sw.cells) {
					const rt = rt0 - sc.ord * BLADE_REVEAL;
					if (rt <= 0) continue;
					// the point under the water: dim, and blue with the water over it
					const under = sc.part === 1 && sc.along > sub;
					// under the page's own UI (the safe area) the blades step back a little
					const a = vis * Math.min(1, rt * 4) * (feather[sc.i] ?? 1) ** 0.6 * (under ? 0.5 : 1);
					const gl = sc.part === 1 && !under ? Math.exp(-(((sc.along - gp) / 0.05) ** 2)) : 0;
					const star = gl > 0.5 && sc.tile !== null;
					const c = sc.i % cols;
					const r = (sc.i / cols) | 0;
					if (sc.tile) {
						const m = 1 + 0.3 * Math.exp(-rt * 3);
						const [tr, tg, tb] = sc.tile;
						if (under) fxPut(fx, c, r, "~", 20, a, [tr * 0.35 + 18, tg * 0.45 + 34, tb * 0.6 + 58]);
						else fxPut(fx, c, r, star ? "*" : sc.ch, star ? 26 : sc.ink, a, [tr * m + gl * 60, tg * m + gl * 60, tb * m + gl * 60]);
					} else if (!under) fxPut(fx, c, r, sc.ch, sc.ink, a * 0.85);
				}
				// its shadow on the water, cast off to the lower right from where it goes in
				if (sw.entryX !== undefined && rt0 > 0.8) {
					const k = vis * Math.min(1, (rt0 - 0.8) / 1.2);
					entries.push({ x: sw.entryX, y: sw.entryY!, k });
					const sl = s.L * 0.42;
					const wpx = Math.max(cw * 1.2, (s.L / s.profile.slender) * 0.7);
					for (let q = 0; q < sl; q += ch * 0.5) {
						const x = sw.entryX + q * 0.82;
						const y = sw.entryY! + q * 0.36;
						const f = 1 - q / sl;
						for (let o = -wpx; o <= wpx; o += cw) {
							const c = Math.floor((x + o * 0.4) / cw);
							const r = Math.floor((y - o * 0.9 * 0.4) / ch);
							if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
							const i = r * cols + c;
							const v = -0.5 * k * f;
							if (glow[i] === 0) glowTouched.push(i);
							if (v < glow[i]) glow[i] = v;
							// over open water a shadow can't be darker than black: a sparse stipple stands in for it
							if ((c + r) % 2 === 0) fxPut(fx, c, r, "·", 27, 0.55 * k * f);
						}
					}
					// the water parting round it: a small ring hugging the blade, and one spreading out
					const rx0 = Math.max(cw * 1.6, (s.L / s.profile.slender) * 1.1);
					for (let j = 0; j < 2; j++) {
						const sp = j === 0 ? 0 : fract(t * 0.45 + si * 0.3);
						const rx = rx0 * (1 + sp * 2.2);
						const ry = rx * 0.42;
						const a = k * (j === 0 ? 0.75 : 0.6 * (1 - sp));
						const n = Math.ceil((rx * 2 * Math.PI) / cw);
						for (let q = 0; q < n; q++) {
							const th = (q / n) * Math.PI * 2;
							const tx = -Math.sin(th) * rx;
							const ty = Math.cos(th) * ry;
							const g = Math.abs(ty) < Math.abs(tx) * 0.35 ? "-" : Math.abs(tx) < Math.abs(ty) * 0.35 ? "|" : tx * ty > 0 ? "\\" : "/";
							fxPut(fx, Math.floor((sw.entryX + Math.cos(th) * rx) / cw), Math.floor((sw.entryY! + Math.sin(th) * ry) / ch), g, 20, a);
						}
					}
				}
				if (rt0 > BLADE_REVEAL) motif(s, sw, t, vis * Math.min(1, (rt0 - BLADE_REVEAL) / 1.5), cw, ch);
			});
		}
		// the companions sit on top of the blades, the lightning on top of everything
		const bo = blades.bolt;
		const k = bo ? boltLight(t - bo.t0) : 0;
		if (blades.lily) paintLily(fx, blades.lily, cw, ch, t);
		if (blades.butterfly) paintButterfly(fx, blades.butterfly, cw, ch, t, -Math.PI / 2 + 0.35 * Math.sin(t * 0.9));
		if (blades.cloud) paintCloud(fx, blades.cloud, cw, ch, t, blades.charge, k, W);
		if (bo && k > 0) paintBolt(fx, glow, glowTouched, bo, k, cw, ch);
		flash = bo && k > 0 ? { x: bo.x1, y: bo.y1, k } : null;
		// the theme's drifting things (under everything above), and the click effects (over everything)
		const tw = blades.themeW;
		if (tw.enten + tw.magatsumi + tw.tobimune + tw.koyoi + tw.kuregumo > 0) paintThemeProps(fx, tw, t, W, rows * ch, cw, ch);
		if (blades.effects.length) effects.paint({ fx: efx, glow, glowTouched, t, W, H: rows * ch, cw, ch }, blades.effects);
		return { bladesOn: fx.touched.length > 0, glowOn: glowTouched.length > 0, fxOn: efx.touched.length > 0 };
	};

	/** washes over the finished frame (canvas in CSS px): the theme's, then each effect's */
	const post = (ctx: CanvasRenderingContext2D, W: number, H: number, t: number) => {
		const tw = blades.themeW;
		for (const id of Object.keys(tw) as Array<BladeId>) {
			if (tw[id] <= 0.003) continue;
			const w = themeWash(id);
			ctx.globalCompositeOperation = w.add ? "lighter" : "source-over";
			ctx.fillStyle = `rgba(${w.rgb[0]},${w.rgb[1]},${w.rgb[2]},${w.a * tw[id]})`;
			ctx.fillRect(0, 0, W, H);
		}
		ctx.globalCompositeOperation = "source-over";
		if (blades.effects.length) effects.post(ctx, W, H, t, blades.effects);
	};

	return {
		paint,
		post,
		entries,
		get fx() {
			return fx;
		},
		get efx() {
			return efx;
		},
		get flash() {
			return flash;
		},
		get glow() {
			return glow;
		},
	};
}
