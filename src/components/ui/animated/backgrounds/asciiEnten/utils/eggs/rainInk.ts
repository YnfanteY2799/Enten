/**
 * Paints the small variant's rain egg (smallEgg.ts) over the finished cell pass: the falling streaks, the rings where
 * drops land, the lightning bolt, the splash rings of a strike and the tornado's funnel; plus the flash over the whole
 * scene. Everything is glyphs (and a solid tile or two for the bolt's core). In dark mode it is pale blue-white ink; in light
 * mode near-black ink on the paper, like the light water.
 */
import { BLACK, RING_INK, RIPPLE, WHITE } from "../scene/glyphLayer.ts";
import { clamp, hash } from "../math.ts";
import { BOLT_LIFE, RING_LIFE, TORNADO_DOWN, TORNADO_OUT, type SmallEgg } from "./smallEgg.ts";
import { OUTLINE } from "../scene/lightPalette.ts";

export interface RainPaint {
	cols: number;
	rows: number;
	cw: number;
	ch: number;
	/** the engine's clock, s */
	t: number;
	light: boolean;
	/** first atlas ink of the egg effects (eggs.ts FX_INKS) */
	fxInk0: number;
	/** the cells the cell pass already painted (rain falls on the water, not over fish and pads) */
	occupied: Uint8Array;
	glyph: (g: string, ink: number, x: number, y: number, a: number) => void;
	/** a solid tile in this cell (raw 0..255 colour, over whatever is there) */
	tile: (i: number, r: number, g: number, b: number) => void;
}

const FX_WHITE = 4;
const FX_BLUE = 3;
const FX_SILVER = 28;

export const createRainInk = (env: { small: SmallEgg }) => {
	const { small } = env;

	/** is there anything to draw */
	const active = () => small.phase !== "off" || small.drops.length > 0 || small.impacts.length > 0 || !!small.bolt || !!small.tornado || small.rings.length > 0;

	const paint = (p: RainPaint) => {
		const { cols, rows, cw, ch, t, light, occupied, glyph, fxInk0 } = p;
		const put = (x: number, y: number, g: string, ink: number, a: number, over = false) => {
			const c = Math.floor(x / cw);
			const r = Math.floor(y / ch);
			if (c < 0 || r < 0 || c >= cols || r >= rows || a <= 0.02) return;
			if (!over && occupied[r * cols + c]) return;
			glyph(g, ink, c * cw, r * ch, Math.min(1, a));
		};
		const rainInk = light ? BLACK : RIPPLE;
		const ringInk = light ? BLACK : RING_INK;
		const lightK = light ? 1.15 : 1;

		// ---- the rain: streaks leaning with the wind, then the rings where they land
		const k = small.rainK;
		if (k > 0.01) {
			for (const d of small.drops) {
				const hx = d.x + d.z * 0.38;
				const hy = d.y - d.z * 0.7;
				const a = (0.62 + 0.2 * ((d.vz - 540) / 120)) * Math.min(1, k * 1.4) * lightK * (1 - clamp((d.z - 330) / 90, 0, 1) * 0.6);
				put(hx, hy, "/", rainInk, a);
				put(hx + 7, hy - 11, "/", rainInk, a * 0.6);
				put(hx + 14, hy - 22, "'", rainInk, a * 0.35);
			}
		}
		for (const im of small.impacts) {
			const f = 1 - im.age / 0.55;
			const a = f * 0.75 * lightK;
			if (im.age < 0.18) put(im.x, im.y, "*", ringInk, a);
			else if (im.age < 0.37) put(im.x, im.y, "o", ringInk, a);
			else {
				put(im.x - cw, im.y, "(", ringInk, a * 0.9);
				put(im.x + cw, im.y, ")", ringInk, a * 0.9);
			}
		}
		// ---- a strike's splash: an ink ellipse spreading from where it landed
		for (const rg of small.rings) {
			const age = (t - rg.t0) / RING_LIFE;
			if (age < 0 || age > 1) continue;
			const rx = 12 + age * 190;
			const ry = rx * 0.62;
			const a = (1 - age) ** 1.4 * 0.8 * lightK;
			const n = Math.ceil((rx * 2 * Math.PI) / cw);
			for (let q = 0; q < n; q++) {
				const th = (q / n) * Math.PI * 2;
				const tx = -Math.sin(th) * rx;
				const ty = Math.cos(th) * ry;
				const g = Math.abs(ty) < Math.abs(tx) * 0.35 ? "-" : Math.abs(tx) < Math.abs(ty) * 0.35 ? "|" : tx * ty > 0 ? "\\" : "/";
				put(rg.x + Math.cos(th) * rx, rg.y + Math.sin(th) * ry, g, ringInk, a);
			}
		}

		// ---- the bolt
		const b = small.bolt;
		if (b) {
			const age = b.age;
			// a hard first stroke, a flicker, a second stroke, then it fades
			const v = age < 0.08 ? 1 : age < 0.17 ? 0.18 : age < 0.36 ? 0.95 : clamp(1 - (age - 0.36) / (BOLT_LIFE - 0.36), 0, 1) * 0.8;
			if (v > 0.02) {
				const core = light ? BLACK : fxInk0 + FX_WHITE;
				const glow = light ? BLACK : fxInk0 + FX_BLUE;
				let segIx = 0;
				for (const [x0, y0, x1, y1] of b.segs) {
					const main = segIx++ < b.main;
					const len = Math.hypot(x1 - x0, y1 - y0);
					const n = Math.max(2, Math.ceil(len / 5));
					const ratio = Math.abs(x1 - x0) / cw / Math.max(Math.abs(y1 - y0) / ch, 1e-3);
					const g = ratio < 0.5 ? "|" : (x1 - x0) * (y1 - y0) > 0 ? "\\" : "/";
					for (let q = 0; q <= n; q++) {
						const f = q / n;
						const x = x0 + (x1 - x0) * f;
						const y = y0 + (y1 - y0) * f;
						const c = Math.floor(x / cw);
						const r = Math.floor(y / ch);
						if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
						if (main) {
							if (light) p.tile(r * cols + c, OUTLINE[0], OUTLINE[1], OUTLINE[2]);
							else p.tile(r * cols + c, 232 * v, 240 * v, 255 * v);
							glyph(g, light ? WHITE : BLACK, c * cw, r * ch, 0.45 * v);
							if (!light) {
								put(x - cw, y, g, glow, 0.38 * v, true);
								put(x + cw, y, g, glow, 0.38 * v, true);
							}
						} else put(x, y, g, core, 0.85 * v, true);
					}
				}
				// where it lands: a burst of sparks
				if (age < 0.3) {
					const sa = (1 - age / 0.3) * 0.9;
					for (let q = 0; q < 8; q++) {
						const th = (q / 8) * Math.PI * 2 + hash(q + 7) * 0.5;
						const rr = 16 + age * 90;
						put(b.x + Math.cos(th) * rr, b.y + Math.sin(th) * rr * 0.62, q % 2 ? "*" : "+", core, sa, true);
					}
				}
			}
		}

		// ---- the tornado: a funnel swaying down out of the cloud, spray round its foot
		const tw = small.tornado;
		if (tw) {
			const down = (() => {
				const u = clamp(tw.age / TORNADO_DOWN, 0, 1);
				return u * u * (3 - 2 * u);
			})();
			const out = clamp((tw.age - TORNADO_DOWN - small.standS) / TORNADO_OUT, 0, 1);
			const grow = 1 - out;
			const topY = -ch;
			const botY = topY + (tw.y - topY) * down;
			const edgeInk = fxInk0 + FX_SILVER;
			const r0 = Math.max(0, Math.floor(topY / ch));
			const r1 = Math.min(rows - 1, Math.floor(botY / ch));
			for (let r = r0; r <= r1; r++) {
				const yy = r * ch + ch / 2;
				const f = clamp((yy - topY) / Math.max(1, tw.y - topY), 0, 1);
				const R = (7 + 86 * (1 - f) ** 1.7) * grow;
				if (R < 2) continue;
				const sway = Math.sin(t * 1.9 + f * 5.2) * 20 * (1 - f * 0.7) + Math.sin(t * 0.8 + 1.3) * 14 * (1 - f);
				const cx = tw.x + sway - (1 - f) * 38;
				const c0 = Math.floor((cx - R) / cw);
				const c1 = Math.floor((cx + R) / cw);
				for (let c = c0; c <= c1; c++) {
					if (c < 0 || c >= cols) continue;
					const u = ((c + 0.5) * cw - cx) / R;
					if (Math.abs(u) > 1) continue;
					const edge = Math.abs(u) > 0.74;
					const spin = Math.floor(t * 7 + f * 11 + c * 0.9);
					const g = edge ? (u < 0 ? "(" : ")") : (["\\", "~", "/", "~"] as const)[((spin % 4) + 4) % 4];
					const al = (edge ? 0.8 : 0.42 + 0.2 * (1 - f)) * (0.5 + 0.5 * down) * grow * (light ? 0.95 : 1);
					const ci = r * cols + c;
					if (!occupied[ci]) {
						// a body of smoke: a dim tile under the strokes (dark: slate on the black; light: charcoal on the paper)
						const tk = (edge ? 1 : 0.7) * (0.45 + 0.55 * down) * grow;
						if (light) p.tile(ci, 243 - (243 - (edge ? 34 : 112)) * tk, 239 - (239 - (edge ? 34 : 112)) * tk, 230 - (230 - (edge ? 40 : 122)) * tk);
						else p.tile(ci, (edge ? 96 : 58) * tk, (edge ? 104 : 66) * tk, (edge ? 122 : 82) * tk);
					}
					glyph(g, light ? WHITE : edgeInk, c * cw, r * ch, Math.min(1, al));
				}
			}
			// spray and foam round the foot once it has touched
			if (down > 0.98) {
				const N = 14;
				for (let q = 0; q < N; q++) {
					const ph = t * 4.6 + (q / N) * Math.PI * 2;
					const rr = (20 + 26 * hash(q * 31 + 5)) * (0.7 + 0.3 * Math.sin(t * 2 + q));
					const lift = (hash(q * 17 + 3) * 0.5 + 0.5) * 14 * Math.sin(t * 3 + q * 2) ** 2;
					put(
						tw.x + Math.cos(ph) * rr,
						tw.y + Math.sin(ph) * rr * 0.45 - lift,
						q % 3 === 0 ? "o" : q % 3 === 1 ? "*" : ".",
						light ? BLACK : RIPPLE,
						0.65 * grow * lightK,
						true,
					);
				}
				put(tw.x, tw.y, "@", light ? BLACK : fxInk0 + FX_SILVER, 0.7 * grow, true);
			}
		}
	};

	/** the flash over the whole scene (after everything else): a brief lift in dark, a brief dip on paper */
	const flashOverlay = (ctx: CanvasRenderingContext2D, W: number, H: number, light: boolean) => {
		const k = small.flash;
		if (k < 0.01) return;
		const b = small.bolt;
		ctx.save();
		if (light) {
			// (on paper a flash cannot be lighter: the whole page dips to a cool shade instead)
			ctx.globalCompositeOperation = "multiply";
			ctx.fillStyle = `rgba(90,100,150,${0.27 * k})`;
			ctx.fillRect(0, 0, W, H);
		} else {
			ctx.globalCompositeOperation = "lighter";
			ctx.fillStyle = `rgba(190,205,255,${0.2 * k})`;
			ctx.fillRect(0, 0, W, H);
			if (b) {
				const gr = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, Math.max(W, H) * 0.55);
				gr.addColorStop(0, `rgba(235,240,255,${0.32 * k})`);
				gr.addColorStop(1, "rgba(235,240,255,0)");
				ctx.fillStyle = gr;
				ctx.fillRect(0, 0, W, H);
			}
		}
		ctx.restore();
	};

	return { active, paint, flashOverlay };
};
