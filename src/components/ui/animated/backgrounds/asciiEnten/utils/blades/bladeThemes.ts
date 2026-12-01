/**
 * The pond themed after a blade (three clicks in a row on it in the blades egg): the decorations take on the blade's
 * colours and a few of its things drift about. The weights cross-fade, so a theme eases in, out, or into another.
 *   淵天 Enten     — teal pads, goldfish-coloured flowers, sparkling water drops
 *   勾罪 Magatsumi — dark pads, a field of crimson flowers, small black butterflies
 *   飛宗 Tobimune  — ashen pads, flame-coloured flowers, embers rising
 *   枯夜 Koyoi     — moonlit pads, white lilies, petals and pollen on the water
 *   刳雲 Kuregumo  — frosted pads, pale ice-blue flowers, mist and the odd ice glint
 */
import { fxPut, type FxBuf } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/eggs.ts";
import { K_CATTAIL, K_CENTER, K_LILY, K_MOSS, K_ROCK } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/decorConsts.ts";
import type { BladeId } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladesEgg.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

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
