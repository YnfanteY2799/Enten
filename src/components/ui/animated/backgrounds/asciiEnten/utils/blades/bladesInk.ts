/**
 * Paints the blades egg into effect buffers each frame: the five blades inking in (hilt first, then the blade
 * sliding out), nailed into the pond (the point under the water dim and blue, a shadow on the water), with a glint
 * and a small motif of their own, the companions (butterfly, storm cloud, lily), the lightning with its glow and the
 * theme's drifting things. The cell pass reads `fx` (over everything but the birds), `efx` (the click effects, over
 * everything) and `glow` (brightens the cells near a strike, darkens them in a blade's shadow); `entries` are where the
 * blades enter the water (for their ripple rings) and `post` washes the finished frame.
 */
import { layoutBladeAt, markNailed, type SwordLayout } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeArt.ts";
import { createBladeEffects } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeEffects.ts";
import { paintThemeProps, themeWash } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladeThemes.ts";
import { boltLight, paintBolt, paintButterfly, paintCloud, paintLily } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/companions.ts";
import { clearFx, fxPut, makeFxBuf } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/eggs.ts";
import { view } from "@/components/ui/animated/backgrounds/asciiEnten/utils/scene/lightPalette.ts";
import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { BladeId, BladesEgg, BladeSlot } from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bladesEgg.ts";

/** seconds for a blade to ink in: the hilt, then the blade sliding out of the habaki */
export const BLADE_REVEAL = 2.4;

const fract = (x: number) => x - Math.floor(x);
const h1 = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);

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
		const vis0 = blades.vis;
		const on = bt >= 0 && vis0 > 0.01;
		if (on) {
			blades.slots().forEach((s, si) => {
				const rt0 = bt - s.delay;
				if (rt0 <= 0) return;
				// variant="progressive": while Enten ascends the other blades fade out
				const vis = s.id === "enten" ? vis0 : vis0 * (1 - blades.fade);
				if (vis <= 0.005) return;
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
			// (on paper a bright wash is a tint, and a dark one is half as heavy)
			ctx.globalCompositeOperation = w.add ? (view.light ? "multiply" : "lighter") : "source-over";
			ctx.fillStyle = `rgba(${w.rgb[0]},${w.rgb[1]},${w.rgb[2]},${w.a * tw[id] * (view.light && !w.add ? 0.5 : 1)})`;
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
