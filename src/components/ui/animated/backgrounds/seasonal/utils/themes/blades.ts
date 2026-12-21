import { cached, createSlot, dissolve, fillRidge, grass, lean, quietLane, tracePool, wobble, type Slot } from "./shared.ts";
import { dragonfly, drawButterfly, fireflies, flock, floaters, glow, meteor, mod, twinkles, visit, wander } from "../life.ts";
import { paintKanji } from "../particles.ts";
import { hash2 } from "../math.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

/**
 * The seven blade palettes' scenes, each on its blade's element: a goldfish pond, a spider-lily hill, a fire with crows on
 * the smoke, a moonlit lily pond, a storm over the hills, a forge, and the quench trough at night.
 *
 * Same composition rule as the other themes: the subject sits right of centre and low, the still part is painted once
 * (`cached`), and `quietLane` thins the label column last. Nothing ends on a straight cut: water sits in a pool with a bank
 * all round, land follows a wandering ridge, and every still layer `dissolve`s toward the labels and the footer.
 */

type BladeState = { back: Slot; front: Slot };

/** A pond: centre and radii in px, and the seed that shapes its edge. */
type Pool = { cx: number; cy: number; rx: number; ry: number; seed: number };

const TAU = Math.PI * 2;
/** Scroll characters stay faint here: these scenes are busier than the older ones. */
const KANJI = { dark: 0.1, light: 0.085 } as const;
/** How every still layer fades: gone by the label column, and thinning out above the footer. */
const MELT = { left: [0.3, 0.6], bottom: [1, 0.9] } as { left: [number, number]; bottom: [number, number] };

function bladeState(): BladeState {
	return { back: createSlot(), front: createSlot() };
}

/* ---------- Shared pieces ---------- */

type PoolInk = { bank: string; deep: string; surface: string; shore: string; rim: string; alpha: number };

/** A pond sunk in its bank: an earth lip, the water darkening away from the far shore, and that shore upside down in it. */
function paintPool(g: CanvasRenderingContext2D, p: Pool, ink: PoolInk): void {
	g.save();
	g.globalAlpha = ink.alpha * 0.75;
	g.fillStyle = ink.bank;
	tracePool(g, p.cx, p.cy + p.ry * 0.1, p.rx * 1.06, p.ry * 1.22, p.seed + 1);
	g.fill();
	const water = g.createLinearGradient(0, p.cy - p.ry, 0, p.cy + p.ry);
	water.addColorStop(0, ink.surface);
	water.addColorStop(0.5, ink.deep);
	water.addColorStop(1, ink.deep);
	g.globalAlpha = ink.alpha;
	g.fillStyle = water;
	tracePool(g, p.cx, p.cy, p.rx, p.ry, p.seed);
	g.fill();
	g.save();
	g.clip();
	// The far shore, upside down in the water: dark under the bank, fading out toward the middle
	const mirror = g.createLinearGradient(0, p.cy - p.ry, 0, p.cy - p.ry * 0.2);
	mirror.addColorStop(0, ink.shore);
	mirror.addColorStop(1, "rgba(0,0,0,0)");
	g.globalAlpha = ink.alpha * 0.6;
	g.fillStyle = mirror;
	g.fillRect(p.cx - p.rx * 1.2, p.cy - p.ry * 1.2, p.rx * 2.4, p.ry * 1.1);
	g.restore();
	g.globalAlpha = ink.alpha * 0.7;
	g.strokeStyle = ink.rim;
	g.lineWidth = 1.2;
	tracePool(g, p.cx, p.cy, p.rx, p.ry, p.seed);
	g.stroke();
	g.restore();
}

/** Run `draw` with everything clipped to the pond's water. */
function inPool(ctx: CanvasRenderingContext2D, p: Pool, draw: () => void): void {
	ctx.save();
	tracePool(ctx, p.cx, p.cy, p.rx, p.ry, p.seed);
	ctx.clip();
	draw();
	ctx.restore();
}

/** Trees on a far shore at `base`, between `x0` and `x1` (fractions of the width): round crowns, a few pines, low scrub between them. Smaller to the left, as if further off. */
function paintTreeline(
	g: CanvasRenderingContext2D,
	w: number,
	base: (x: number) => number,
	x0: number,
	x1: number,
	size: number,
	color: string,
	alpha: number,
	seed: number,
): void {
	g.save();
	g.globalAlpha = alpha;
	g.fillStyle = color;
	g.beginPath();
	for (let x = w * x0; x < w * x1; x += size * 0.22) {
		const r = size * (0.14 + hash2(Math.round(x), 5, seed) * 0.12);
		g.moveTo(x + r, base(x));
		g.arc(x, base(x), r, Math.PI, 0);
	}
	g.fill();
	const n = Math.ceil(((x1 - x0) * w) / (size * 0.62));
	for (let i = 0; i < n; i++) {
		const x = w * x0 + (i + hash2(i, 1, seed) * 0.7) * size * 0.62;
		const near = 0.55 + 0.45 * Math.min(1, Math.max(0, (x / w - x0) / (x1 - x0)));
		const tall = size * near * (0.6 + hash2(i, 2, seed) * 0.7);
		const y = base(x) + 1;
		g.beginPath();
		if (hash2(i, 3, seed) < 0.35) {
			for (let tier = 0; tier < 3; tier++) {
				const ty = y - tall * (0.25 + tier * 0.33);
				const half = tall * (0.34 - tier * 0.08);
				g.moveTo(x - half, ty + tall * 0.18);
				g.lineTo(x, ty - tall * 0.2);
				g.lineTo(x + half, ty + tall * 0.18);
			}
			g.rect(x - 0.8, y - tall * 0.3, 1.6, tall * 0.3);
		} else {
			g.arc(x, y - tall * 0.55, tall * 0.42, 0, TAU);
			g.arc(x - tall * 0.25, y - tall * 0.32, tall * 0.3, 0, TAU);
			g.arc(x + tall * 0.27, y - tall * 0.36, tall * 0.32, 0, TAU);
		}
		g.fill();
	}
	g.restore();
}

/** Reeds at a bank, leaning together with the wind. Some carry a seed head. */
function reeds(c: SceneContext, o: { x0: number; x1: number; base: number; n: number; tall: number; color: string; head: string; seed: number }): void {
	const { ctx, w } = c;
	ctx.save();
	ctx.lineCap = "round";
	for (let i = 0; i < o.n; i++) {
		const x = w * (o.x0 + (o.x1 - o.x0) * hash2(i, 1, o.seed));
		const tall = o.tall * (0.6 + hash2(i, 2, o.seed) * 0.6);
		const bend = lean(c, i * 0.6 + o.seed) * tall * 0.08;
		const tipX = x + bend + (hash2(i, 3, o.seed) - 0.5) * tall * 0.15;
		const tipY = o.base - tall;
		ctx.strokeStyle = o.color;
		ctx.lineWidth = 1.3;
		ctx.beginPath();
		ctx.moveTo(x, o.base);
		ctx.quadraticCurveTo(x + bend * 0.2, o.base - tall * 0.5, tipX, tipY);
		ctx.stroke();
		if (hash2(i, 4, o.seed) < 0.4) {
			ctx.fillStyle = o.head;
			ctx.beginPath();
			ctx.ellipse(tipX, tipY + tall * 0.1, 1.6, tall * 0.1, 0, 0, TAU);
			ctx.fill();
		}
	}
	ctx.restore();
}

/** Rings opening on the water and fading, each on its own clock, inside the pool. */
function ripples(c: SceneContext, p: Pool, o: { n: number; seed: number; color: string; size: number; alpha: number }): void {
	const { ctx, t } = c;
	ctx.strokeStyle = o.color;
	ctx.lineWidth = 1;
	for (let i = 0; i < o.n; i++) {
		const every = 4 + hash2(i, 1, o.seed) * 3;
		const clock = (c.reduced ? 1.5 : t) + hash2(i, 2, o.seed) * every;
		const k = mod(clock, every) / every;
		const run = Math.floor(clock / every);
		const x = p.cx + (hash2(i, run, o.seed) - 0.4) * p.rx * 1.1;
		const y = p.cy + (hash2(i, run + 7, o.seed) - 0.5) * p.ry * 1.1;
		ctx.globalAlpha = o.alpha * (1 - k);
		ctx.beginPath();
		ctx.ellipse(x, y, o.size * (0.3 + k * 1.6), o.size * (0.1 + k * 0.5), 0, 0, TAU);
		ctx.stroke();
	}
	ctx.globalAlpha = 1;
}

/** Smoke or steam rising from `x, y` in soft puffs that widen and thin as they climb. */
function plume(
	c: SceneContext,
	o: { x: number; y: number; rgb: string; n: number; rise: number; spread: number; size: number; alpha: number; speed: number },
): void {
	const { ctx, t } = c;
	for (let i = 0; i < o.n; i++) {
		const k = c.reduced ? (i + 0.5) / o.n : mod(t * o.speed + i / o.n, 1);
		const drift = Math.sin(k * 3 + i * 1.7) * o.spread * k + c.gust * 30 * k;
		glow(ctx, o.rgb, o.x + drift, o.y - k * o.rise, o.size * (0.5 + k * 1.4), o.alpha * Math.min(1, k * 5) * (1 - k));
	}
}

/** Glints of light lying on a water surface, each flashing up and away on its own clock. */
function glints(c: SceneContext, o: { x0: number; x1: number; y0: number; y1: number; n: number; seed: number; color: string; alpha: number }): void {
	const { ctx, w, t } = c;
	ctx.fillStyle = o.color;
	for (let i = 0; i < o.n; i++) {
		const on = c.reduced ? 0.5 : Math.max(0, Math.sin(t * (0.8 + hash2(i, 3, o.seed)) + i * 2.3)) ** 2;
		if (on < 0.05) continue;
		const x = o.x0 + (o.x1 - o.x0) * hash2(i, 1, o.seed);
		const y = o.y0 + (o.y1 - o.y0) * hash2(i, 2, o.seed);
		ctx.globalAlpha = on * o.alpha;
		ctx.fillRect(x, y, w * (0.02 + hash2(i, 4, o.seed) * 0.03), 1.2);
	}
	ctx.globalAlpha = 1;
}

/** Stones along a bank, following the pool's near edge from `a0` to `a1` (radians, 0 is the right end). */
function bankStones(g: CanvasRenderingContext2D, p: Pool, a0: number, a1: number, n: number, color: string, lit: string, alpha: number): void {
	g.save();
	for (let i = 0; i < n; i++) {
		const a = a0 + (a1 - a0) * ((i + hash2(i, 1, p.seed) * 0.6) / n);
		const x = p.cx + Math.cos(a) * p.rx * 1.04;
		const y = p.cy + Math.sin(a) * p.ry * 1.16;
		const r = p.rx * (0.03 + hash2(i, 2, p.seed) * 0.035);
		g.globalAlpha = alpha;
		g.fillStyle = color;
		g.beginPath();
		g.ellipse(x, y, r, r * 0.6, 0, 0, TAU);
		g.fill();
		g.globalAlpha = alpha * 0.6;
		g.fillStyle = lit;
		g.beginPath();
		g.ellipse(x - r * 0.25, y - r * 0.22, r * 0.5, r * 0.2, 0, 0, TAU);
		g.fill();
	}
	g.restore();
}

/** A crow at rest, side on, facing left: it looks about, and now and then shakes out its wings. */
function drawPerchedCrow(c: SceneContext, x: number, y: number, s: number, color: string): void {
	const { ctx, t } = c;
	const look = c.reduced ? 0 : Math.sign(Math.sin(t * 0.45)) * 0.18;
	const shake = visit(c, 9, 0.8, 2);
	const lift = shake ? Math.sin(shake.k * Math.PI * 3) * 0.5 : 0;
	ctx.save();
	ctx.translate(x, y);
	ctx.fillStyle = color;
	ctx.strokeStyle = color;
	ctx.lineWidth = Math.max(0.8, s * 0.05);
	ctx.beginPath();
	ctx.moveTo(-s * 0.05, 0);
	ctx.lineTo(-s * 0.08, -s * 0.22);
	ctx.moveTo(s * 0.08, 0);
	ctx.lineTo(s * 0.06, -s * 0.22);
	ctx.stroke();
	ctx.beginPath();
	ctx.ellipse(0, -s * 0.42, s * 0.34, s * 0.22, -0.35, 0, TAU);
	ctx.moveTo(s * 0.2, -s * 0.36);
	ctx.lineTo(s * 0.66, -s * 0.12);
	ctx.lineTo(s * 0.62, -s * 0.04);
	ctx.lineTo(s * 0.18, -s * 0.26);
	ctx.fill();
	ctx.save();
	ctx.translate(-s * 0.28, -s * 0.62);
	ctx.rotate(look);
	ctx.beginPath();
	ctx.arc(0, 0, s * 0.15, 0, TAU);
	ctx.moveTo(-s * 0.1, -s * 0.05);
	ctx.lineTo(-s * 0.38, s * 0.03);
	ctx.lineTo(-s * 0.1, s * 0.07);
	ctx.fill();
	ctx.restore();
	if (lift > 0) {
		ctx.beginPath();
		ctx.moveTo(-s * 0.05, -s * 0.5);
		ctx.quadraticCurveTo(s * 0.1, -s * (0.9 + lift * 0.5), s * 0.45, -s * (0.75 + lift * 0.6));
		ctx.lineTo(s * 0.25, -s * 0.45);
		ctx.fill();
	}
	ctx.restore();
}

/* ---------- 淵天 Enten: goldfish in a deep pool ---------- */

/** A goldfish from above: round body, head toward `heading`, a wide double tail fanning behind, a shadow on the bed. */
function drawGoldfish(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	s: number,
	heading: number,
	beat: number,
	body: string,
	fin: string,
	depth: number,
): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(heading);
	const base = ctx.globalAlpha;
	// Shadow on the bottom, offset as if the light comes from the upper left
	ctx.globalAlpha = base * 0.25;
	ctx.fillStyle = "#000";
	ctx.beginPath();
	ctx.ellipse(s * 0.25, s * 0.5, s * 0.6, s * 0.3, 0, 0, TAU);
	ctx.fill();
	ctx.globalAlpha = base * depth * 0.8;
	ctx.fillStyle = fin;
	for (const side of [-1, 1]) {
		ctx.beginPath();
		ctx.moveTo(-s * 0.45, 0);
		ctx.bezierCurveTo(-s * 0.9, side * s * (0.5 + beat * 0.25), -s * 1.35, side * s * (0.6 + beat * 0.2), -s * 1.6, side * s * (0.2 + beat * 0.25));
		ctx.quadraticCurveTo(-s * 1.1, side * s * 0.1, -s * 0.45, 0);
		ctx.fill();
	}
	// Side fins
	ctx.beginPath();
	ctx.ellipse(0.05 * s, 0.3 * s, s * 0.2, s * 0.08, 0.6 + beat * 0.2, 0, TAU);
	ctx.ellipse(0.05 * s, -0.3 * s, s * 0.2, s * 0.08, -0.6 - beat * 0.2, 0, TAU);
	ctx.fill();
	ctx.globalAlpha = base * depth;
	ctx.fillStyle = body;
	ctx.beginPath();
	ctx.ellipse(0, 0, s * 0.62, s * 0.33, 0, 0, TAU);
	ctx.fill();
	ctx.restore();
	ctx.globalAlpha = 1;
}

/** A leaf: a pointed oval with its midrib. Afloat, `squash` flattens it; falling, it turns edge-on and back. */
function drawLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, turn: number, leaf: string, rib: string, squash = 0.45): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(turn);
	ctx.scale(1, squash);
	ctx.fillStyle = leaf;
	ctx.beginPath();
	ctx.moveTo(-s, 0);
	ctx.quadraticCurveTo(0, -s * 0.6, s, 0);
	ctx.quadraticCurveTo(0, s * 0.6, -s, 0);
	ctx.fill();
	ctx.strokeStyle = rib;
	ctx.lineWidth = 0.8;
	ctx.beginPath();
	ctx.moveTo(-s * 0.9, 0);
	ctx.lineTo(s * 0.9, 0);
	ctx.stroke();
	ctx.restore();
}

const GOLDFISH_DARK = [
	["#ff6a45", "#ffb08f"],
	["#f0bc58", "#ffe0a0"],
	["#f4ece0", "#ff8a65"],
	["#ff6a45", "#f0bc58"],
	["#e0482c", "#ff9a7a"],
	["#ff8a50", "#ffd0a0"],
] as const;
const GOLDFISH_LIGHT = [
	["#c8321e", "#e86a4a"],
	["#d8962a", "#f0c060"],
	["#fbf6ec", "#d8502e"],
	["#b8321c", "#d89a2a"],
	["#a92a18", "#e0603e"],
	["#d4561e", "#f0a060"],
] as const;

export const enten: ScenePainter<BladeState> = {
	id: "enten",
	veil: { light: "rgba(238,234,226,0.1)", dark: "rgba(11,12,16,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "淵",
	init: bladeState,
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const pool: Pool = { cx: w * 0.72, cy: h * 0.79, rx: w * 0.3, ry: h * 0.066, seed: 2 };
		const shore = pool.cy - pool.ry;
		const swell = wobble(9, 2.5);
		const bank = (x: number): number => shore - h * 0.006 + swell(x);
		paintKanji(c, "淵", dark ? "#f0bc58" : "#17485a", dark ? KANJI.dark : KANJI.light, 0.72);
		const back = cached(s.back, c, w, h, (g) => {
			const hills = wobble(5, h * 0.014);
			fillRidge(g, w, h, dark ? "#1a2432" : "#8fa39c", dark ? 0.7 : 0.3, (x) => shore - h * 0.06 + hills(x) - (x / w) * h * 0.025);
			fillRidge(g, w, h, dark ? "#111a1c" : "#9fb092", dark ? 0.95 : 0.4, bank);
			paintTreeline(g, w, bank, 0.4, 1.04, w * 0.09, dark ? "#0b1416" : "#4f6b58", dark ? 0.95 : 0.55, 11);
			paintPool(g, pool, {
				bank: dark ? "#1e2a2c" : "#7d8a70",
				deep: dark ? "#081420" : "#2f6676",
				surface: dark ? "#1e3a50" : "#a6c6c6",
				shore: dark ? "#03080c" : "#3c5a50",
				rim: dark ? "#3c5a6c" : "#f6f2e8",
				alpha: dark ? 0.97 : 0.6,
			});
			bankStones(g, pool, 0.3, 2.6, 9, dark ? "#2a3436" : "#6d7466", dark ? "#5a6a6c" : "#f4efe4", dark ? 0.9 : 0.6);
			dissolve(g, w, h, MELT);
		});
		ctx.drawImage(back, 0, 0, w, h);
		inPool(ctx, pool, () => {
			glints(c, {
				x0: pool.cx - pool.rx * 0.5,
				x1: pool.cx + pool.rx * 0.5,
				y0: shore + pool.ry * 0.5,
				y1: shore + pool.ry * 0.9,
				n: 9,
				seed: 5,
				color: dark ? "#c8d8ea" : "#fffaf0",
				alpha: dark ? 0.55 : 0.85,
			});
			ripples(c, pool, { n: 5, seed: 7, color: dark ? "#9fb4cc" : "#f6f2e8", size: w * 0.05, alpha: dark ? 0.5 : 0.75 });
			// Goldfish, each circling its own patch: the deep ones dimmer
			const fish = dark ? GOLDFISH_DARK : GOLDFISH_LIGHT;
			for (let i = 0; i < fish.length; i++) {
				const clock = (c.reduced ? 3 : t) * (0.22 + hash2(i, 1, 21) * 0.14) * (i % 2 === 0 ? 1 : -1) + i * 1.7;
				const cx = pool.cx + (hash2(i, 2, 21) - 0.55) * pool.rx * 0.9;
				const cy = pool.cy + (hash2(i, 3, 21) - 0.45) * pool.ry * 0.8;
				const rx = pool.rx * (0.14 + hash2(i, 4, 21) * 0.16);
				const ry = pool.ry * (0.22 + hash2(i, 5, 21) * 0.25);
				const dir = i % 2 === 0 ? 1 : -1;
				const heading = Math.atan2(Math.cos(clock) * ry * dir, -Math.sin(clock) * rx * dir);
				const [body, fin] = fish[i] ?? GOLDFISH_LIGHT[0];
				drawGoldfish(
					ctx,
					cx + Math.cos(clock) * rx,
					cy + Math.sin(clock) * ry,
					w * (0.036 + hash2(i, 6, 21) * 0.018),
					heading,
					Math.sin(t * 6 + i),
					body,
					fin,
					0.65 + hash2(i, 7, 21) * 0.35,
				);
			}
			for (let i = 0; i < 4; i++) {
				const x = pool.cx - pool.rx * 0.6 + mod(hash2(i, 1, 30) + (c.reduced ? 0 : t) * 0.005 * (1 + i * 0.3), 1) * pool.rx * 1.4;
				const y = pool.cy + (hash2(i, 2, 30) - 0.5) * pool.ry * 1.2 + Math.sin(t * 0.6 + i) * 1.5;
				drawLeaf(ctx, x, y, w * 0.026, hash2(i, 3, 30) * TAU + t * 0.05, dark ? "#8a5a22" : "#c0782a", dark ? "#3a2a10" : "#7a4a18");
			}
			ctx.strokeStyle = dark ? "#cfe0f0" : "#f6f2e8";
			ctx.lineWidth = 0.8;
			floaters(c, { n: 8, seed: 44, vx: 0, vy: -9, from: 1, to: 2 }, (x, y, size) => {
				const bx = pool.cx - pool.rx * 0.5 + (x / w) * pool.rx * 1.3;
				const by = pool.cy + pool.ry - (y / h) * pool.ry * 2;
				ctx.globalAlpha = dark ? 0.45 : 0.6;
				ctx.beginPath();
				ctx.arc(bx, by, size, 0, TAU);
				ctx.stroke();
			});
			ctx.globalAlpha = 1;
		});
		// Autumn leaves letting go of the far trees, and dragonflies over the water
		floaters(c, { n: 7, seed: 47, vx: -8, vy: 12, from: w * 0.016, to: w * 0.024 }, (x, y, size, turn, i) => {
			if (x < w * 0.5 || y < shore - h * 0.14 || y > pool.cy + pool.ry) return;
			ctx.globalAlpha = Math.min(1, (y - shore + h * 0.14) / (h * 0.04)) * 0.9;
			const leaf = dark ? (i % 2 ? "#e0702c" : "#f0bc58") : i % 2 ? "#c8501e" : "#d8962a";
			drawLeaf(ctx, x, y, size, turn, leaf, dark ? "#5a2a10" : "#7a3a14", 0.25 + 0.75 * Math.abs(Math.cos(turn * 1.4)));
		});
		ctx.globalAlpha = 1;
		const wing = dark ? "#cfe0f0" : "#ffffff";
		dragonfly(c, { x: w * 0.72, y: shore - h * 0.012, reach: w * 0.1, s: w * 0.05, seed: 3, body: dark ? "#ff6a45" : "#b8321c", wing });
		dragonfly(c, { x: w * 0.88, y: pool.cy - h * 0.01, reach: w * 0.08, s: w * 0.045, seed: 8, body: dark ? "#6fb6c2" : "#17485a", wing });
		reeds(c, {
			x0: 0.34,
			x1: 0.46,
			base: pool.cy + pool.ry * 0.5,
			n: 7,
			tall: h * 0.09,
			color: dark ? "#1f3326" : "#4f7258",
			head: dark ? "#3a2a1c" : "#6a4a2a",
			seed: 4,
		});
		reeds(c, {
			x0: 0.9,
			x1: 1.02,
			base: pool.cy + pool.ry * 1.05,
			n: 9,
			tall: h * 0.11,
			color: dark ? "#1f3326" : "#3f6248",
			head: dark ? "#3a2a1c" : "#6a4a2a",
			seed: 3,
		});
		quietLane(c, dark ? 0.55 : 0.8);
	},
};

/* ---------- 勾罪 Magatsumi: a hill of spider lilies, black butterflies ---------- */

/** A red spider lily: a bare stem and a ring of thin curled petals with long upswept stamens. */
function drawSpiderLily(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, sway: number, petal: string, stamen: string, stem: string): void {
	const hx = x + sway * s * 0.2;
	const hy = y - s;
	ctx.lineCap = "round";
	ctx.strokeStyle = stem;
	ctx.lineWidth = Math.max(0.8, s * 0.04);
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.quadraticCurveTo(x + sway * s * 0.05, y - s * 0.5, hx, hy);
	ctx.stroke();
	for (let i = 0; i < 6; i++) {
		const a = (i / 6) * TAU + sway * 0.2;
		ctx.strokeStyle = petal;
		ctx.lineWidth = Math.max(1.2, s * 0.08);
		ctx.beginPath();
		ctx.moveTo(hx, hy);
		ctx.quadraticCurveTo(
			hx + Math.cos(a) * s * 0.3,
			hy + Math.sin(a) * s * 0.18,
			hx + Math.cos(a + 0.7) * s * 0.32,
			hy + Math.sin(a + 0.7) * s * 0.2 - s * 0.08,
		);
		ctx.stroke();
		ctx.strokeStyle = stamen;
		ctx.lineWidth = Math.max(0.6, s * 0.022);
		ctx.beginPath();
		ctx.moveTo(hx, hy);
		ctx.quadraticCurveTo(hx + Math.cos(a) * s * 0.42, hy - s * 0.22, hx + Math.cos(a) * s * 0.6, hy - s * 0.3 + Math.sin(a) * s * 0.1);
		ctx.stroke();
	}
	ctx.lineCap = "butt";
}

export const magatsumi: ScenePainter<BladeState> = {
	id: "magatsumi",
	veil: { light: "rgba(240,233,234,0.1)", dark: "rgba(13,10,14,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "華",
	init: bladeState,
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		// The near hill climbs to the right; the far one is lower and wanders
		const nearLine = wobble(4, h * 0.007);
		const farLine = wobble(13, h * 0.014);
		const hill = (x: number): number => h * 0.86 - Math.sin(Math.min(1, Math.max(0, (x / w - 0.3) / 0.75)) * Math.PI * 0.62) * h * 0.1 + nearLine(x);
		const far = (x: number): number => h * 0.75 + farLine(x) - (x / w) * h * 0.02;
		const moon = { x: w * 0.8, y: h * 0.56, r: Math.min(w * 0.1, 24) };
		paintKanji(c, "華", dark ? "#ff4f6d" : "#a1142f", dark ? KANJI.dark : KANJI.light, 0.7);
		const back = cached(s.back, c, w, h, (g) => {
			// A red moon low over the hill, with its haze
			glow(g, dark ? "255,90,110" : "196,40,60", moon.x, moon.y, moon.r * 4, dark ? 0.35 : 0.22);
			g.globalAlpha = dark ? 0.92 : 0.8;
			g.fillStyle = dark ? "#ffd6dc" : "#f8d0d6";
			g.beginPath();
			g.arc(moon.x, moon.y, moon.r, 0, TAU);
			g.fill();
			g.globalAlpha = 1;
			fillRidge(g, w, h, dark ? "#2a0d16" : "#9a5a66", dark ? 0.9 : 0.3, far);
			// Red points of the far field
			for (let i = 0; i < 46; i++) {
				const x = w * (0.4 + hash2(i, 1, 13) * 0.62);
				g.globalAlpha = dark ? 0.7 : 0.6;
				g.fillStyle = dark ? "#c0283e" : "#c4162e";
				g.fillRect(x, far(x) + 2 + hash2(i, 2, 13) * h * 0.035, 1.6, 1.6);
			}
			g.globalAlpha = 1;
			fillRidge(g, w, h, dark ? "#07040a" : "#8a5a6a", dark ? 1 : 0.24, hill);
			dissolve(g, w, h, { left: MELT.left, bottom: [1, 0.86] });
		});
		ctx.drawImage(back, 0, 0, w, h);
		// Thin cloud drawing across the moon, and mist lying between the hills
		for (let i = 0; i < 2; i++) {
			const at = mod(i * 0.55 + (c.reduced ? 2 : t) * (0.018 + i * 0.007), 1.5) - 0.2;
			glow(ctx, dark ? "40,10,20" : "250,232,236", w * at, moon.y + moon.r * (0.4 - i * 0.7), w * 0.34, dark ? 0.75 : 0.8, 0.12);
		}
		const mist = (c.reduced ? 0 : Math.sin(t * 0.15)) * w * 0.05;
		glow(ctx, dark ? "120,30,50" : "255,236,238", w * 0.75 + mist, h * 0.79, w * 0.45, dark ? 0.4 : 0.6, 0.12);
		flock(c, { every: 17, length: 10, delay: 6, n: 5, y: 0.6, climb: 0.05, span: w * 0.022, color: dark ? "#05030a" : "#2a1a22", alpha: 0.85 });
		grass(c, { ridge: hill, x0: 0.5, x1: 1.02, n: 18, tall: h * 0.014, color: dark ? "#1e2e22" : "#5a7a50", alpha: dark ? 0.9 : 0.45, seed: 2 });
		// The field along the near hill: back rows small and dim, front rows tall
		const petal = dark ? "#ff3a5c" : "#c4162e";
		const stamen = dark ? "#ff8a9e" : "#e0485e";
		const stem = dark ? "#2a4a2e" : "#3a5a34";
		for (let row = 0; row < 3; row++) {
			const n = 6 + row * 3;
			ctx.globalAlpha = 0.6 + row * 0.2;
			for (let i = 0; i < n; i++) {
				const x = w * (0.5 + (i + hash2(i, row, 5) * 0.8) * (0.52 / n));
				const size = w * (0.045 + row * 0.028) * (0.8 + hash2(i, row, 6) * 0.4);
				drawSpiderLily(ctx, x, hill(x) + row * h * 0.022 + h * 0.004, size, lean(c, i * 0.7 + row), petal, stamen, stem);
			}
		}
		ctx.globalAlpha = 1;
		// Black butterflies working the flowers, and petals lifting off
		const wings = dark ? "#07050a" : "#160f18";
		const edge = dark ? "#ff4f6d" : "#a1142f";
		for (const [i, seed] of [1.1, 4.6, 8.3].entries()) {
			const at = wander(t * 0.5, seed);
			const beat = c.reduced ? 0.8 : Math.abs(Math.sin(t * 7 + seed));
			drawButterfly(ctx, w * (0.72 + at.x * 0.16), h * (0.68 + i * 0.035 + at.y * 0.04), w * 0.036, at.x * 0.6, beat, wings, edge);
		}
		ctx.fillStyle = petal;
		floaters(c, { n: 16, seed: 31, vx: -6, vy: -8, from: 1.4, to: 2.8 }, (x, y, size, turn) => {
			if (x < w * 0.45 || y < h * 0.5) return;
			ctx.globalAlpha = 0.75;
			ctx.beginPath();
			ctx.ellipse(x, y, size * 1.6, size * 0.5, turn, 0, TAU);
			ctx.fill();
		});
		ctx.globalAlpha = 1;
		quietLane(c, dark ? 0.5 : 0.82);
	},
};

/* ---------- 飛宗 Tobimune: a fire on the rocks, crows on the smoke ---------- */

/** A crow feather: a long dark vane on a quill, curving a little. */
function drawFeather(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, turn: number, vane: string): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(turn);
	ctx.fillStyle = vane;
	ctx.beginPath();
	ctx.moveTo(0, -s);
	ctx.quadraticCurveTo(s * 0.34, -s * 0.2, s * 0.06, s * 0.7);
	ctx.lineTo(-s * 0.06, s * 0.7);
	ctx.quadraticCurveTo(-s * 0.3, -s * 0.3, 0, -s);
	ctx.fill();
	ctx.restore();
}

/** One layer of flame tongues standing on `base` between `x0` and `x1` (fractions of the width), tallest in the middle. */
function flameLayer(
	c: SceneContext,
	o: { x0: number; x1: number; base: number; tall: number; tongues: number; color: string; alpha: number; seed: number },
): void {
	const { ctx, w, h, t } = c;
	ctx.globalAlpha = o.alpha;
	ctx.fillStyle = o.color;
	ctx.beginPath();
	ctx.moveTo(w * o.x0, o.base + h * 0.01);
	const step = (o.x1 - o.x0) / o.tongues;
	for (let i = 0; i < o.tongues; i++) {
		const x = w * (o.x0 + (i + 0.5) * step);
		const flick = c.reduced ? 0.75 : 0.55 + 0.45 * Math.sin(t * (3 + hash2(i, 1, o.seed) * 2.4) + i * 1.9);
		const bulge = Math.sin(((i + 0.5) / o.tongues) * Math.PI) ** 1.4;
		const rise = h * o.tall * (0.2 + 0.8 * bulge) * flick * (0.75 + hash2(i, 2, o.seed) * 0.5);
		const sway = c.gust * 8 + Math.sin(t * 1.6 + i * 1.3) * w * 0.01;
		ctx.quadraticCurveTo(x - w * step * 0.5, o.base - rise * 0.45, x + sway, o.base - rise);
		ctx.quadraticCurveTo(x + w * step * 0.35, o.base - rise * 0.4, x + w * step * 0.5, o.base - rise * 0.08);
	}
	ctx.lineTo(w * o.x1, o.base + h * 0.01);
	ctx.closePath();
	ctx.fill();
	ctx.globalAlpha = 1;
}

/** A bare tree on the rocks, branches reaching over the fire: where the crow sits. Returns the perch. */
function paintSnag(g: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): { x: number; y: number } {
	g.strokeStyle = color;
	g.lineCap = "round";
	const limb = (x0: number, y0: number, a: number, len: number, width: number, depth: number): void => {
		const x1 = x0 + Math.cos(a) * len;
		const y1 = y0 + Math.sin(a) * len;
		g.lineWidth = width;
		g.beginPath();
		g.moveTo(x0, y0);
		g.quadraticCurveTo(x0 + Math.cos(a + 0.3) * len * 0.5, y0 + Math.sin(a + 0.3) * len * 0.5, x1, y1);
		g.stroke();
		if (depth > 0) {
			limb(x1, y1, a - 0.5, len * 0.62, width * 0.6, depth - 1);
			limb(x1, y1, a + 0.45, len * 0.55, width * 0.6, depth - 1);
		}
	};
	limb(x, y, -Math.PI / 2 - 0.12, s * 0.5, s * 0.07, 0);
	const top = { x: x + Math.cos(-Math.PI / 2 - 0.12) * s * 0.5, y: y + Math.sin(-Math.PI / 2 - 0.12) * s * 0.5 };
	limb(top.x, top.y, -Math.PI / 2 - 0.6, s * 0.32, s * 0.045, 2);
	limb(top.x, top.y, -0.45, s * 0.42, s * 0.045, 1);
	return { x: top.x + Math.cos(-0.45) * s * 0.3, y: top.y + Math.sin(-0.45) * s * 0.3 };
}

export const tobimune: ScenePainter<BladeState> = {
	id: "tobimune",
	veil: { light: "rgba(242,235,225,0.1)", dark: "rgba(17,12,10,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "炎",
	init: bladeState,
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const crags = wobble(6, h * 0.01);
		const rock = (x: number): number => h * 0.875 + crags(x) - Math.abs(Math.sin(x / 26 + 0.4)) * h * 0.008 - Math.min(1, Math.max(0, x / w)) ** 2 * h * 0.025;
		const base = h * 0.86;
		const fire = { x0: 0.6, x1: 0.98 };
		const snag = { x: w * 0.52, y: rock(w * 0.52), s: Math.min(w * 0.42, h * 0.16) };
		const perch = { x: snag.x + snag.s * 0.24, y: snag.y - snag.s * 0.62 };
		paintKanji(c, "炎", dark ? "#ff7d33" : "#b23e0c", dark ? KANJI.dark : KANJI.light, 0.72);
		const back = cached(s.back, c, w, h, (g) => {
			const heat = g.createLinearGradient(0, h * 0.5, 0, h);
			heat.addColorStop(0, "rgba(255,120,40,0)");
			heat.addColorStop(1, dark ? "rgba(255,110,40,0.28)" : "rgba(200,80,20,0.13)");
			g.fillStyle = heat;
			g.fillRect(0, h * 0.5, w, h * 0.5);
			const ridge = wobble(17, h * 0.016);
			fillRidge(g, w, h, dark ? "#2a1812" : "#a8897a", dark ? 0.75 : 0.3, (x) => h * 0.8 + ridge(x) - (x / w) * h * 0.03);
			dissolve(g, w, h, MELT);
		});
		ctx.drawImage(back, 0, 0, w, h);
		// Smoke going up off the fire, and the crows that ride it
		plume(c, {
			x: w * 0.8,
			y: base - h * 0.12,
			rgb: dark ? "70,58,54" : "120,104,96",
			n: 8,
			rise: h * 0.3,
			spread: w * 0.08,
			size: w * 0.14,
			alpha: dark ? 0.55 : 0.4,
			speed: 0.06,
		});
		flock(c, { every: 13, length: 9, delay: 3, n: 5, y: 0.56, climb: 0.05, span: w * 0.026, color: dark ? "#050404" : "#1a130e", alpha: 0.9 });
		const breath = c.reduced ? 1 : 0.85 + 0.15 * Math.sin(t * 2.3) * Math.sin(t * 0.9);
		glow(ctx, dark ? "255,140,60" : "230,110,40", w * 0.79, base - h * 0.05, w * 0.5, (dark ? 0.55 : 0.36) * breath, 0.7);
		// Back to front: the gold heart, the orange body, a bright core
		flameLayer(c, { ...fire, base, tall: 0.12, tongues: 6, color: dark ? "#ffc65a" : "#e8a030", alpha: dark ? 0.9 : 0.8, seed: 1 });
		flameLayer(c, { x0: fire.x0 + 0.03, x1: fire.x1 - 0.02, base, tall: 0.09, tongues: 7, color: dark ? "#ff7d33" : "#c4480e", alpha: 1, seed: 2 });
		flameLayer(c, {
			x0: fire.x0 + 0.1,
			x1: fire.x1 - 0.08,
			base,
			tall: 0.05,
			tongues: 4,
			color: dark ? "#ffe0a0" : "#f6c060",
			alpha: dark ? 0.9 : 0.75,
			seed: 3,
		});
		const front = cached(s.front, c, w, h, (g) => {
			// Logs crossed under the fire, a ring of stones, and the rocks it all stands on
			g.lineCap = "round";
			for (const [x0, x1, y0, y1] of [
				[0.62, 0.94, 0.012, -0.012],
				[0.66, 0.98, -0.01, 0.014],
			] as const) {
				g.strokeStyle = dark ? "#1a0d08" : "#3a2418";
				g.lineWidth = h * 0.016;
				g.beginPath();
				g.moveTo(w * x0, base + h * y0);
				g.lineTo(w * x1, base + h * y1);
				g.stroke();
			}
			fillRidge(g, w, h, dark ? "#0a0706" : "#3a2a20", dark ? 1 : 0.7, rock);
			for (let i = 0; i < 8; i++) {
				const x = w * (fire.x0 - 0.02 + (i / 7) * (fire.x1 - fire.x0 + 0.04));
				g.fillStyle = dark ? "#1e1612" : "#5a463a";
				g.beginPath();
				g.ellipse(x, rock(x) + 1, w * 0.028, h * 0.009, 0, Math.PI, 0);
				g.fill();
				g.fillStyle = dark ? "#ff8a40" : "#e08040";
				g.globalAlpha = 0.5;
				g.fillRect(x - w * 0.015, rock(x) - h * 0.008, w * 0.03, 1);
				g.globalAlpha = 1;
			}
			paintSnag(g, snag.x, snag.y, snag.s, dark ? "#0a0706" : "#3a2a20");
			dissolve(g, w, h, { left: [0.28, 0.5], bottom: MELT.bottom });
		});
		ctx.drawImage(front, 0, 0, w, h);
		drawPerchedCrow(c, perch.x, perch.y, w * 0.07, dark ? "#050404" : "#1a130e");
		// Embers, and feathers carried up on the heat
		floaters(c, { n: 22, seed: 61, vx: 4, vy: -30, from: 0.8, to: 1.8 }, (x, y, size, _, i) => {
			if (x < w * 0.55 || y < h * 0.42 || y > base) return;
			const fade = Math.min(1, (y - h * 0.42) / (h * 0.25));
			glow(ctx, i % 3 === 0 ? "255,214,120" : dark ? "255,120,50" : "220,90,20", x, y, size * 3, fade * (0.5 + 0.5 * Math.sin(t * 4 + i)));
		});
		floaters(c, { n: 5, seed: 62, vx: -3, vy: -11, from: 5, to: 8 }, (x, y, size, turn) => {
			if (x < w * 0.5 || y < h * 0.44 || y > h * 0.8) return;
			ctx.globalAlpha = Math.min(1, (y - h * 0.44) / (h * 0.1), (h * 0.8 - y) / (h * 0.1)) * 0.9;
			drawFeather(ctx, x, y, size, turn * 0.4 + 0.6, dark ? "#0a0808" : "#241c18");
		});
		ctx.globalAlpha = 1;
		quietLane(c, dark ? 0.5 : 0.8);
	},
};

/* ---------- 枯夜 Koyoi: a moonlit lily pond ---------- */

/** A lily pad with its notch, foreshortened, and on some a white lily with a gold heart and a pink blush at the base. */
function drawPad(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	r: number,
	turn: number,
	pad: string,
	vein: string,
	lily: string | null,
	blush: string,
	heart: string,
): void {
	ctx.fillStyle = pad;
	ctx.beginPath();
	ctx.ellipse(x, y, r, r * 0.34, 0, turn + 0.22, turn + TAU - 0.22);
	ctx.lineTo(x, y);
	ctx.fill();
	ctx.strokeStyle = vein;
	ctx.lineWidth = 0.6;
	ctx.beginPath();
	for (let i = 1; i < 6; i++) {
		const a = turn + 0.22 + (i / 6) * (TAU - 0.44);
		ctx.moveTo(x, y);
		ctx.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.27);
	}
	ctx.stroke();
	if (!lily) return;
	for (const [ring, color, length] of [
		[0, blush, 0.3],
		[1, lily, 0.26],
	] as const) {
		ctx.fillStyle = color;
		for (let i = 0; i < 7; i++) {
			const a = (i / 7) * TAU + ring * 0.45;
			ctx.beginPath();
			ctx.ellipse(x + Math.cos(a) * r * 0.2, y - r * 0.14 + Math.sin(a) * r * 0.07 - ring * r * 0.05, r * length, r * 0.085, a, 0, TAU);
			ctx.fill();
		}
	}
	ctx.fillStyle = heart;
	ctx.beginPath();
	ctx.arc(x, y - r * 0.2, r * 0.07, 0, TAU);
	ctx.fill();
}

/** A heron standing in the shallows, side on, facing left. Every so often it stabs down at the water and straightens again. */
function drawHeron(c: SceneContext, x: number, y: number, s: number, body: string, legs: string): void {
	const { ctx } = c;
	const strike = visit(c, 11, 1.6, 4);
	const dip = strike ? Math.sin(Math.min(1, strike.k * 1.4) * Math.PI) : 0;
	ctx.save();
	ctx.translate(x, y);
	ctx.strokeStyle = legs;
	ctx.lineWidth = Math.max(0.8, s * 0.03);
	ctx.beginPath();
	ctx.moveTo(-s * 0.02, 0);
	ctx.lineTo(0, -s * 0.42);
	ctx.moveTo(s * 0.06, 0);
	ctx.lineTo(s * 0.04, -s * 0.42);
	ctx.stroke();
	ctx.fillStyle = body;
	ctx.beginPath();
	ctx.ellipse(s * 0.04, -s * 0.55, s * 0.26, s * 0.14, -0.3, 0, TAU);
	ctx.moveTo(s * 0.22, -s * 0.52);
	ctx.lineTo(s * 0.46, -s * 0.4);
	ctx.lineTo(s * 0.2, -s * 0.46);
	ctx.fill();
	// The neck folds back in an S, and reaches down to the water when it strikes
	const hx = -s * (0.2 + dip * 0.18);
	const hy = -s * (1.0 - dip * 0.82);
	ctx.strokeStyle = body;
	ctx.lineWidth = Math.max(1.2, s * 0.06);
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(-s * 0.12, -s * 0.62);
	ctx.bezierCurveTo(-s * (0.02 - dip * 0.1), -s * (0.8 - dip * 0.3), -s * (0.3 + dip * 0.05), -s * (0.85 - dip * 0.5), hx, hy);
	ctx.stroke();
	ctx.fillStyle = body;
	ctx.beginPath();
	ctx.arc(hx, hy, s * 0.06, 0, TAU);
	ctx.moveTo(hx - s * 0.03, hy - s * 0.02);
	ctx.lineTo(hx - s * 0.3, hy + s * (0.02 + dip * 0.15));
	ctx.lineTo(hx - s * 0.03, hy + s * 0.03);
	ctx.fill();
	ctx.restore();
}

export const koyoi: ScenePainter<BladeState> = {
	id: "koyoi",
	veil: { light: "rgba(237,240,236,0.1)", dark: "rgba(10,16,19,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "夜",
	init: bladeState,
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const pool: Pool = { cx: w * 0.71, cy: h * 0.8, rx: w * 0.31, ry: h * 0.076, seed: 5 };
		const shore = pool.cy - pool.ry;
		const swell = wobble(3, 2);
		const bank = (x: number): number => shore - h * 0.005 + swell(x);
		const mx = w * 0.79;
		const my = h * 0.53;
		const r = Math.min(w * 0.1, 25);
		paintKanji(c, "夜", dark ? "#8fd6c4" : "#2c6b5f", dark ? KANJI.dark : KANJI.light, 0.68);
		const back = cached(s.back, c, w, h, (g) => {
			// The moon: on a light page a pale disc with a rim and a cool halo, so it still reads
			glow(g, dark ? "200,230,240" : "140,180,190", mx, my, r * 4, dark ? 0.28 : 0.3);
			g.fillStyle = dark ? "#eef4f0" : "#fbfcf6";
			g.globalAlpha = dark ? 0.92 : 1;
			g.beginPath();
			g.arc(mx, my, r, 0, TAU);
			g.fill();
			g.globalAlpha = dark ? 0.15 : 0.35;
			g.strokeStyle = dark ? "#9ab8c0" : "#7fa49c";
			g.lineWidth = 1.2;
			g.stroke();
			g.globalAlpha = 1;
			const hills = wobble(8, h * 0.012);
			fillRidge(g, w, h, dark ? "#0e1c24" : "#9ab4ae", dark ? 0.8 : 0.3, (x) => shore - h * 0.05 + hills(x));
			fillRidge(g, w, h, dark ? "#0a1416" : "#a8bcae", dark ? 0.95 : 0.38, bank);
			paintTreeline(g, w, bank, 0.4, 1.04, w * 0.08, dark ? "#050d0e" : "#3c5a4c", dark ? 0.95 : 0.5, 21);
			paintPool(g, pool, {
				bank: dark ? "#162426" : "#7f9284",
				deep: dark ? "#061218" : "#2c6b5f",
				surface: dark ? "#1c3844" : "#b4ccc4",
				shore: dark ? "#020708" : "#2c4a40",
				rim: dark ? "#2e4e56" : "#f4f6f2",
				alpha: dark ? 0.97 : 0.5,
			});
			bankStones(g, pool, 0.35, 2.5, 8, dark ? "#1a2a2c" : "#6a7a70", dark ? "#4a6a6c" : "#f4f6f2", dark ? 0.85 : 0.55);
			dissolve(g, w, h, MELT);
		});
		ctx.drawImage(back, 0, 0, w, h);
		twinkles(c, { x0: 0.52, x1: 1, y0: 0.4, y1: 0.62, n: 12, seed: 17, color: dark ? "#eef4f0" : "#2c6b5f", size: w * 0.01 });
		meteor(c, {
			every: 12,
			length: 1.4,
			delay: 5,
			head: dark ? "rgba(238,244,240,0.95)" : "rgba(44,107,95,0.85)",
			tail: dark ? "rgba(238,244,240,0)" : "rgba(44,107,95,0)",
		});
		// Mist coming off the water, drifting along the far shore
		for (let i = 0; i < 2; i++) {
			const at = mod(i * 0.6 + (c.reduced ? 2 : t) * (0.012 + i * 0.005), 1.4) - 0.1;
			glow(ctx, dark ? "160,200,200" : "255,255,255", w * at, shore + h * 0.004, w * 0.4, dark ? 0.16 : 0.55, 0.1);
		}
		const ink = {
			pad: dark ? "#2a5a4e" : "#2c6b5f",
			vein: dark ? "#3e7a6a" : "#4f8a7a",
			lily: dark ? "#f4f6f2" : "#ffffff",
			blush: dark ? "#e8b8c8" : "#f0c0cc",
			heart: dark ? "#f2d35a" : "#d8b030",
		};
		inPool(ctx, pool, () => {
			// The moon's road on the water, broken by the swell
			ctx.fillStyle = dark ? "#eef4f0" : "#ffffff";
			for (let i = 0; i < 12; i++) {
				const y = shore + h * 0.006 + i * pool.ry * 0.16;
				const wob = Math.sin((c.reduced ? 2 : t) * 1.4 + i * 1.7) * w * 0.018;
				ctx.globalAlpha = (dark ? 0.6 : 0.85) * (1 - i / 13);
				ctx.fillRect(mx - w * (0.05 - i * 0.002) + wob, y, w * (0.1 - i * 0.004), 1.4);
			}
			ctx.globalAlpha = 1;
			// Pads drifting a little on the swell, bigger as they come nearer
			for (let i = 0; i < 11; i++) {
				const drift = Math.sin((c.reduced ? 2 : t) * 0.3 + i * 2) * w * 0.01;
				const depth = hash2(i, 2, 40);
				const x = pool.cx + (hash2(i, 1, 40) - 0.45) * pool.rx * 1.2 + drift;
				const y = shore + pool.ry * (0.35 + depth * 1.45);
				drawPad(ctx, x, y, w * (0.03 + depth * 0.045), hash2(i, 3, 40) * TAU, ink.pad, ink.vein, hash2(i, 4, 40) < 0.5 ? ink.lily : null, ink.blush, ink.heart);
			}
			ripples(c, pool, { n: 4, seed: 41, color: dark ? "#8fd6c4" : "#f4f6f2", size: w * 0.045, alpha: 0.55 });
		});
		drawHeron(c, w * 0.93, pool.cy - pool.ry * 0.1, Math.min(w * 0.17, h * 0.06), dark ? "#0a1618" : "#3c5a54", dark ? "#1a2a2c" : "#5a7a70");
		// Pollen hanging over the water, and fireflies along the bank
		fireflies(c, { x0: 0.5, x1: 1, y0: 0.62, y1: 0.84, n: 16, seed: 42, rgb: dark ? "242,211,90" : "200,160,30", size: 1.6, alpha: 0.85 });
		reeds(c, {
			x0: 0.36,
			x1: 0.48,
			base: pool.cy + pool.ry * 0.5,
			n: 7,
			tall: h * 0.08,
			color: dark ? "#16302a" : "#3c6a58",
			head: dark ? "#2a2418" : "#5a4a2a",
			seed: 6,
		});
		reeds(c, {
			x0: 0.84,
			x1: 1,
			base: pool.cy + pool.ry * 1.05,
			n: 8,
			tall: h * 0.1,
			color: dark ? "#16302a" : "#2c5a4a",
			head: dark ? "#2a2418" : "#5a4a2a",
			seed: 9,
		});
		quietLane(c, dark ? 0.5 : 0.82);
	},
};

/* ---------- 刳雲 Kuregumo: a storm over the hills ---------- */

/** One bolt from the cloud base down, forking once. Seeded per strike so each strike has its own shape. */
function traceBolt(ctx: CanvasRenderingContext2D, x: number, y: number, long: number, seed: number): void {
	let px = x;
	let py = y;
	ctx.beginPath();
	ctx.moveTo(px, py);
	let fork: { x: number; y: number } | null = null;
	for (let i = 1; i <= 8; i++) {
		px += (hash2(i, seed, 2) - 0.5) * long * 0.22;
		py += long / 8;
		ctx.lineTo(px, py);
		if (i === 3) fork = { x: px, y: py };
	}
	if (fork) {
		ctx.moveTo(fork.x, fork.y);
		ctx.lineTo(fork.x + long * 0.12, fork.y + long * 0.16);
		ctx.lineTo(fork.x + long * 0.1, fork.y + long * 0.28);
	}
}

/** The cloud bank: heaped puffs over a ragged underside, lit crowns on top. Painted `1.3w` wide so it can drift, and thinned out at its left end. */
function paintClouds(g: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
	const base = h * 0.6;
	const tones = dark ? (["#1c2436", "#2a3550", "#3a4868"] as const) : (["#5a6478", "#7d879a", "#a6aebd"] as const);
	// Underside first: a row of low, flattened puffs, so it is ragged rather than ruled
	g.fillStyle = tones[0];
	g.globalAlpha = dark ? 1 : 0.85;
	for (let i = 0; i < 22; i++) {
		const x = w * (0.25 + (i / 21) * 1.05);
		g.beginPath();
		g.ellipse(x, base - h * 0.035 + hash2(i, 1, 37) * h * 0.012, w * (0.06 + hash2(i, 2, 37) * 0.05), h * (0.016 + hash2(i, 3, 37) * 0.012), 0, 0, TAU);
		g.fill();
	}
	for (const [layer, tone] of tones.entries()) {
		g.fillStyle = tone;
		g.globalAlpha = dark ? 0.95 : 0.8;
		for (let i = 0; i < 16; i++) {
			const x = w * (0.3 + hash2(i, layer, 31) * 0.95);
			const r = w * (0.07 + hash2(i, layer + 4, 31) * 0.07) * (1 - layer * 0.18);
			const y = base - h * (0.045 + layer * 0.022) - hash2(i, layer + 8, 31) * h * 0.035;
			g.beginPath();
			g.arc(x, y, r, 0, TAU);
			g.fill();
		}
	}
	g.globalAlpha = 1;
	dissolve(g, w * 1.3, h, { left: [0.2, 0.42] });
}

/** A lone pine on the ridge, its crown streaming in the wind. */
function drawPine(c: SceneContext, x: number, y: number, s: number, color: string): void {
	const { ctx } = c;
	const bend = lean(c, 0.3, 1.1) * 0.06 + 0.05 + c.gust * 0.05;
	ctx.save();
	ctx.translate(x, y);
	ctx.fillStyle = color;
	ctx.strokeStyle = color;
	ctx.lineCap = "round";
	ctx.lineWidth = Math.max(1.2, s * 0.05);
	ctx.beginPath();
	ctx.moveTo(0, 0);
	ctx.quadraticCurveTo(-s * 0.05, -s * 0.5, s * bend * 2, -s);
	ctx.stroke();
	for (let i = 0; i < 4; i++) {
		const k = 0.4 + i * 0.17;
		const px = s * bend * 2 * k * k;
		const py = -s * k;
		const reach = s * (0.42 - i * 0.07);
		ctx.beginPath();
		ctx.ellipse(px + reach * (0.15 + bend * 3), py, reach, s * 0.07, bend * 2, 0, TAU);
		ctx.fill();
	}
	ctx.restore();
}

export const kuregumo: ScenePainter<BladeState> = {
	id: "kuregumo",
	veil: { light: "rgba(232,235,240,0.1)", dark: "rgba(10,13,20,0.1)" },
	fieldGlyphs: "、。｜・",
	kanji: "雷",
	init: bladeState,
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const base = h * 0.6;
		const farLine = wobble(11, h * 0.016);
		const nearLine = wobble(2, h * 0.008);
		const ridge = (x: number): number => h * 0.83 + farLine(x) - Math.abs(Math.sin(x / 50 + 1)) * h * 0.02;
		const near = (x: number): number => h * 0.9 - (x / w) * h * 0.04 + nearLine(x);
		// A strike every few seconds: one bright flash and one weaker after it, well under three a second
		const strike = visit(c, 6.5, 0.5, 1.5);
		const flash = strike ? (strike.k < 0.2 ? 1 : strike.k > 0.45 && strike.k < 0.6 ? 0.55 : 0) : 0;
		// And now and then the cloud lights from inside, with no bolt
		const sheet = visit(c, 9, 0.35, 5);
		const inner = sheet && sheet.k < 0.5 ? 0.6 : 0;
		paintKanji(c, "雷", dark ? "#ffe07a" : "#2d4ca8", dark ? KANJI.dark : KANJI.light, 0.72);
		if (flash > 0) glow(ctx, dark ? "169,198,255" : "255,240,180", w * 0.78, h * 0.7, w * 0.6, (dark ? 0.2 : 0.3) * flash, 0.8);
		// Rain hanging under the cloud in soft shafts, leaning with the wind
		for (let i = 0; i < 5; i++) {
			const x = w * (0.55 + i * 0.11) + Math.sin(t * 0.2 + i) * w * 0.03 - c.wind * 0.15;
			glow(ctx, dark ? "90,110,150" : "120,130,150", x, base + h * 0.12, w * 0.1, dark ? 0.22 : 0.14, 2.4);
		}
		const clouds = cached(s.back, c, w * 1.3, h, (g) => paintClouds(g, w, h, dark));
		const roll = (c.reduced ? 0 : Math.sin(t * 0.03)) * w * 0.1 - w * 0.1;
		ctx.drawImage(clouds, roll, 0, w * 1.3, h);
		if (inner > 0)
			glow(ctx, dark ? "170,190,255" : "255,240,190", w * (0.6 + hash2(sheet?.run ?? 0, 1, 33) * 0.3), base - h * 0.05, w * 0.22, inner * 0.5, 0.5);
		if (flash > 0) glow(ctx, dark ? "190,214,255" : "255,236,170", w * 0.78, base - h * 0.02, w * 0.4, flash * 0.5, 0.35);
		if (strike && flash > 0) {
			const x = w * (0.6 + hash2(strike.run, 1, 71) * 0.32);
			ctx.save();
			ctx.lineJoin = "round";
			ctx.strokeStyle = dark ? "#ffe07a" : "#ffd23a";
			ctx.globalAlpha = flash;
			ctx.lineWidth = 2.6;
			traceBolt(ctx, x, base, ridge(x) - base, strike.run);
			ctx.stroke();
			ctx.strokeStyle = "#ffffff";
			ctx.lineWidth = 1;
			ctx.stroke();
			ctx.restore();
			glow(ctx, dark ? "255,224,122" : "255,210,60", x, ridge(x), w * 0.2, flash * 0.6, 0.3);
		}
		// Rain streaks
		ctx.strokeStyle = dark ? "#8ea6d0" : "#4f5a70";
		ctx.lineWidth = 0.9;
		ctx.globalAlpha = dark ? 0.45 : 0.4;
		ctx.beginPath();
		floaters(c, { n: 48, seed: 72, vx: -20, vy: 220, from: 6, to: 11 }, (x, y, size) => {
			if (x < w * 0.45 || y < base || y > near(x)) return;
			ctx.moveTo(x, y);
			ctx.lineTo(x - size * 0.25, y + size);
		});
		ctx.stroke();
		ctx.globalAlpha = 1;
		// Hills under the storm, lit for an instant by each strike
		const hills = cached(s.front, c, w, h, (g) => {
			fillRidge(g, w, h, dark ? "#0c111c" : "#6a7488", dark ? 0.95 : 0.35, ridge);
			fillRidge(g, w, h, dark ? "#04060a" : "#3a4458", dark ? 1 : 0.5, near);
			dissolve(g, w, h, MELT);
		});
		ctx.drawImage(hills, 0, 0, w, h);
		drawPine(c, w * 0.86, near(w * 0.86) + 1, Math.min(w * 0.3, h * 0.11), dark ? "#04060a" : "#3a4458");
		grass(c, { ridge: near, x0: 0.45, x1: 1.02, n: 24, tall: h * 0.016, color: dark ? "#1a2236" : "#4a5468", alpha: 0.85, seed: 5 });
		// Rain landing on the near hill
		ctx.fillStyle = dark ? "#a9c6ff" : "#4f5a70";
		for (let i = 0; i < 10 && !c.reduced; i++) {
			const clock = t * 2.2 + i * 0.31;
			const k = clock % 1;
			const x = w * (0.5 + hash2(Math.floor(clock), i, 4) * 0.5);
			ctx.globalAlpha = (1 - k) * 0.6;
			ctx.fillRect(x - k * 3, near(x) - k * 3, 1, 1);
			ctx.fillRect(x + k * 3, near(x) - k * 3, 1, 1);
		}
		ctx.globalAlpha = 1;
		if (flash > 0) glow(ctx, dark ? "190,214,255" : "255,240,190", w * 0.75, h * 0.84, w * 0.4, flash * 0.25, 0.2);
		quietLane(c, dark ? 0.5 : 0.82);
	},
};

/* ---------- 無銘 Mumei: the forge, and the quench at night ---------- */

/** An anvil on its stump, horn to the left, with the glowing bar across its face. */
function drawAnvil(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, iron: string, wood: string, bar: string): void {
	ctx.fillStyle = wood;
	ctx.beginPath();
	ctx.moveTo(x - s * 0.4, y);
	ctx.lineTo(x - s * 0.34, y - s * 0.32);
	ctx.lineTo(x + s * 0.34, y - s * 0.32);
	ctx.lineTo(x + s * 0.4, y);
	ctx.fill();
	ctx.fillStyle = iron;
	ctx.beginPath();
	ctx.moveTo(x - s * 0.9, y - s * 0.82);
	ctx.quadraticCurveTo(x - s * 0.55, y - s * 0.82, x - s * 0.42, y - s * 0.92);
	ctx.lineTo(x + s * 0.6, y - s * 0.92);
	ctx.lineTo(x + s * 0.6, y - s * 0.75);
	ctx.lineTo(x + s * 0.3, y - s * 0.7);
	ctx.lineTo(x + s * 0.22, y - s * 0.5);
	ctx.lineTo(x + s * 0.4, y - s * 0.4);
	ctx.lineTo(x + s * 0.4, y - s * 0.32);
	ctx.lineTo(x - s * 0.4, y - s * 0.32);
	ctx.lineTo(x - s * 0.4, y - s * 0.4);
	ctx.lineTo(x - s * 0.22, y - s * 0.5);
	ctx.lineTo(x - s * 0.3, y - s * 0.7);
	ctx.quadraticCurveTo(x - s * 0.6, y - s * 0.72, x - s * 0.9, y - s * 0.82);
	ctx.fill();
	// The face and horn catch the forge light
	ctx.strokeStyle = bar;
	ctx.globalAlpha *= 0.55;
	ctx.lineWidth = 1.2;
	ctx.beginPath();
	ctx.moveTo(x - s * 0.88, y - s * 0.83);
	ctx.quadraticCurveTo(x - s * 0.55, y - s * 0.83, x - s * 0.42, y - s * 0.92);
	ctx.lineTo(x + s * 0.6, y - s * 0.92);
	ctx.stroke();
	ctx.globalAlpha /= 0.55;
	ctx.fillStyle = bar;
	ctx.fillRect(x - s * 0.25, y - s * 0.99, s * 0.75, s * 0.07);
}

/** The hammer, swung from the right: raised between blows, down on the bar at `hit`. */
function drawHammer(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, raise: number, head: string, haft: string): void {
	ctx.save();
	ctx.translate(x + s * 0.95, y + s * 0.05);
	ctx.rotate(-raise * 1.1);
	ctx.strokeStyle = haft;
	ctx.lineWidth = Math.max(1.4, s * 0.07);
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(0, 0);
	ctx.lineTo(-s * 0.85, -s * 0.06);
	ctx.stroke();
	ctx.fillStyle = head;
	ctx.fillRect(-s * 0.98, -s * 0.2, s * 0.2, s * 0.3);
	ctx.restore();
}

/** The hearth: a domed kiln of fitted stones with a stack beside it. The glowing mouth is drawn live over it. */
function paintHearth(g: CanvasRenderingContext2D, x: number, y: number, s: number, stone: string, seam: string): void {
	const dome = (): void => {
		g.beginPath();
		g.moveTo(x - s * 0.62, y);
		g.bezierCurveTo(x - s * 0.62, y - s * 0.55, x - s * 0.3, y - s * 0.72, x, y - s * 0.72);
		g.bezierCurveTo(x + s * 0.3, y - s * 0.72, x + s * 0.62, y - s * 0.55, x + s * 0.62, y);
		g.closePath();
	};
	// The stack, tapering as it climbs
	g.fillStyle = stone;
	g.beginPath();
	g.moveTo(x + s * 0.12, y - s * 0.5);
	g.lineTo(x + s * 0.17, y - s * 1.5);
	g.lineTo(x + s * 0.37, y - s * 1.5);
	g.lineTo(x + s * 0.44, y - s * 0.5);
	g.fill();
	dome();
	g.fill();
	g.save();
	dome();
	g.clip();
	// Courses of stones, staggered
	g.strokeStyle = seam;
	g.lineWidth = 0.9;
	for (let row = 0; row < 6; row++) {
		const ry = y - (s * 0.72 * row) / 6;
		const step = s * 0.2;
		for (let col = -4; col <= 4; col++) {
			const sx = x + col * step + (row % 2) * step * 0.5;
			g.beginPath();
			g.ellipse(sx, ry - s * 0.06, step * 0.46, s * 0.055, 0, 0, TAU);
			g.stroke();
		}
	}
	g.restore();
	g.strokeStyle = seam;
	g.beginPath();
	for (let row = 1; row < 6; row++) {
		const ry = y - s * 0.5 - (s * row) / 6;
		g.moveTo(x + s * (0.14 + row * 0.004), ry);
		g.lineTo(x + s * (0.42 - row * 0.008), ry);
	}
	g.stroke();
}

export const mumei: ScenePainter<BladeState> = {
	id: "mumei",
	veil: { light: "rgba(236,235,232,0.1)", dark: "rgba(15,15,16,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "鍛",
	init: bladeState,
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const swell = wobble(7, 2);
		const ground = (x: number): number => h * 0.885 + swell(x);
		const floor = h * 0.885;
		const hearth = { x: w * 0.88, s: Math.min(w * 0.3, 74) };
		const anvil = { x: w * 0.6, s: Math.min(w * 0.19, 46) };
		paintKanji(c, "鍛", dark ? "#ff9a4a" : "#9a4a1c", dark ? KANJI.dark : KANJI.light, 0.7);
		// Chimney smoke
		plume(c, {
			x: hearth.x + hearth.s * 0.27,
			y: floor - hearth.s * 1.5,
			rgb: dark ? "64,60,58" : "130,126,120",
			n: 7,
			rise: h * 0.22,
			spread: w * 0.06,
			size: w * 0.09,
			alpha: dark ? 0.55 : 0.4,
			speed: 0.07,
		});
		const back = cached(s.back, c, w, h, (g) => {
			paintHearth(g, hearth.x, floor, hearth.s, dark ? "#24201e" : "#6a645c", dark ? "#3a3430" : "#8a847a");
			fillRidge(g, w, h, dark ? "#0a0908" : "#4a4642", dark ? 1 : 0.5, ground);
			dissolve(g, w, h, { left: [0.36, 0.56], bottom: MELT.bottom });
		});
		ctx.drawImage(back, 0, 0, w, h);
		// The hearth's mouth breathes
		const breath = c.reduced ? 0.8 : 0.75 + 0.25 * Math.sin(t * 1.7) * Math.sin(t * 0.63);
		const mouthY = floor - hearth.s * 0.04;
		glow(ctx, dark ? "255,140,60" : "230,110,40", hearth.x, mouthY - hearth.s * 0.2, hearth.s * 1.4, (dark ? 0.55 : 0.4) * breath, 0.7);
		ctx.fillStyle = dark ? "#ffb066" : "#f08a3a";
		ctx.globalAlpha = 0.6 + 0.4 * breath;
		ctx.beginPath();
		ctx.ellipse(hearth.x - hearth.s * 0.05, mouthY, hearth.s * 0.22, hearth.s * 0.26, 0, Math.PI, 0);
		ctx.fill();
		ctx.fillStyle = dark ? "#ffe0a0" : "#ffd080";
		ctx.globalAlpha = 0.5 + 0.5 * breath;
		ctx.beginPath();
		ctx.ellipse(hearth.x - hearth.s * 0.05, mouthY, hearth.s * 0.12, hearth.s * 0.12, 0, Math.PI, 0);
		ctx.fill();
		ctx.globalAlpha = 1;
		// A strike every couple of seconds throws sparks off the bar
		const beat = 2.4;
		const since = c.reduced ? 1 : mod(t, beat);
		const hit = Math.max(0, 1 - since / 0.35);
		const barY = floor - anvil.s * 0.96;
		const barX = anvil.x + anvil.s * 0.12;
		glow(ctx, dark ? "255,150,70" : "230,110,40", barX, barY, anvil.s * (0.9 + hit * 0.6), (dark ? 0.45 : 0.3) + hit * 0.45, 0.6);
		drawAnvil(ctx, anvil.x, floor + 1, anvil.s, dark ? "#34363c" : "#34373c", dark ? "#2a1d14" : "#5a3e28", dark ? "#ffb066" : "#e06a20");
		// The hammer rises slowly and comes down fast
		const swing = c.reduced
			? 0.6
			: since < 0.12
				? 1 - since / 0.12
				: since < beat - 0.25
					? Math.min(1, (since - 0.12) / 0.9)
					: 1 - (since - beat + 0.25) / 0.25;
		drawHammer(ctx, barX, barY, anvil.s, swing * 0.9, dark ? "#4a4c52" : "#3a3c42", dark ? "#6a4a30" : "#7a5a38");
		if (!c.reduced && since < 1.2) {
			const run = Math.floor(t / beat);
			for (let i = 0; i < 16; i++) {
				const a = -Math.PI / 2 + (hash2(i, run, 80) - 0.5) * 2.6;
				const speed = anvil.s * (1.2 + hash2(i, run, 81) * 1.8);
				const x = barX + Math.cos(a) * speed * since;
				const y = barY + Math.sin(a) * speed * since + 140 * since * since;
				if (y > floor) continue;
				glow(ctx, hash2(i, run, 82) < 0.3 ? "255,240,190" : "255,170,80", x, y, 2.6, (1 - since / 1.2) * 0.95);
			}
		}
		floaters(c, { n: 12, seed: 83, vx: 3, vy: -16, from: 0.8, to: 1.6 }, (x, y, sz, _, i) => {
			if (x < w * 0.5 || y < h * 0.5 || y > floor) return;
			glow(ctx, "255,160,70", x, y, sz * 2.6, (0.4 + 0.6 * Math.sin(t * 3 + i)) * Math.min(1, (y - h * 0.5) / (h * 0.15)));
		});
		quietLane(c, dark ? 0.5 : 0.8);
	},
};

/** The trough, seen a little from above: a rounded stone basin with its water, `s` wide, front edge at `y`. */
function paintTrough(g: CanvasRenderingContext2D, x: number, y: number, s: number, stone: string, water: string, rim: string): void {
	const depth = s * 0.16;
	g.fillStyle = stone;
	g.beginPath();
	g.roundRect(x - s / 2, y - depth * 1.25, s, depth * 1.4, depth * 0.45);
	g.fill();
	g.fillStyle = water;
	g.beginPath();
	g.ellipse(x, y - depth * 0.82, s * 0.42, depth * 0.3, 0, 0, TAU);
	g.fill();
	g.strokeStyle = rim;
	g.lineWidth = 1;
	g.stroke();
}

/** A stone lantern: footing, post, the lit firebox and a roof with upturned eaves. The firebox is drawn live over it. */
function paintLantern(g: CanvasRenderingContext2D, x: number, y: number, s: number, stone: string): void {
	g.fillStyle = stone;
	g.fillRect(x - s * 0.22, y - s * 0.12, s * 0.44, s * 0.12);
	g.fillRect(x - s * 0.08, y - s * 0.72, s * 0.16, s * 0.6);
	g.fillRect(x - s * 0.22, y - s * 0.78, s * 0.44, s * 0.08);
	g.fillRect(x - s * 0.18, y - s * 1.02, s * 0.06, s * 0.24);
	g.fillRect(x + s * 0.12, y - s * 1.02, s * 0.06, s * 0.24);
	g.beginPath();
	g.moveTo(x - s * 0.38, y - s * 1.0);
	g.quadraticCurveTo(x - s * 0.2, y - s * 1.08, x, y - s * 1.26);
	g.quadraticCurveTo(x + s * 0.2, y - s * 1.08, x + s * 0.38, y - s * 1.0);
	g.closePath();
	g.fill();
	g.beginPath();
	g.arc(x, y - s * 1.3, s * 0.06, 0, TAU);
	g.fill();
}

export const mumeiNight: ScenePainter<BladeState> = {
	id: "mumei-night",
	veil: { light: "rgba(229,233,238,0.1)", dark: "rgba(9,12,16,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "焼",
	init: bladeState,
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const swell = wobble(12, 2);
		const ground = (x: number): number => h * 0.88 + swell(x);
		const trough = { x: w * 0.77, y: h * 0.88, s: Math.min(w * 0.4, 100) };
		const waterY = trough.y - trough.s * 0.13;
		const lantern = { x: w * 0.53, y: h * 0.88, s: Math.min(w * 0.14, h * 0.05) };
		const fireY = lantern.y - lantern.s * 0.9;
		const moon = { x: w * 0.86, y: h * 0.47, r: Math.min(w * 0.06, 15) };
		paintKanji(c, "焼", dark ? "#7fbbe8" : "#275a80", dark ? KANJI.dark : KANJI.light, 0.68);
		const back = cached(s.back, c, w, h, (g) => {
			// A thin moon, cut by its own shadow
			glow(g, dark ? "200,220,240" : "120,160,200", moon.x, moon.y, moon.r * 4, dark ? 0.22 : 0.25);
			g.fillStyle = dark ? "#e6ebf2" : "#fbfdff";
			g.beginPath();
			g.arc(moon.x, moon.y, moon.r, 0, TAU);
			g.fill();
			g.globalCompositeOperation = "destination-out";
			g.beginPath();
			g.arc(moon.x - moon.r * 0.45, moon.y - moon.r * 0.2, moon.r * 0.92, 0, TAU);
			g.fill();
			g.globalCompositeOperation = "source-over";
			const hills = wobble(19, h * 0.018);
			fillRidge(g, w, h, dark ? "#0e1824" : "#8a9cb0", dark ? 0.9 : 0.3, (x) => h * 0.8 + hills(x) - Math.abs(Math.sin(x / 55 + 0.6)) * h * 0.025);
			fillRidge(g, w, h, dark ? "#05080c" : "#4c5464", dark ? 1 : 0.45, ground);
			paintTrough(g, trough.x, trough.y, trough.s, dark ? "#1c2430" : "#5a6470", dark ? "#0a1a2a" : "#275a80", dark ? "#3a5a78" : "#c8d8e8");
			paintLantern(g, lantern.x, lantern.y, lantern.s, dark ? "#1c2430" : "#4a5260");
			dissolve(g, w, h, { left: [0.3, 0.5], bottom: MELT.bottom });
		});
		twinkles(c, { x0: 0.52, x1: 1, y0: 0.4, y1: 0.62, n: 12, seed: 90, color: dark ? "#e6ebf2" : "#275a80", size: w * 0.01 });
		meteor(c, {
			every: 14,
			length: 1.3,
			delay: 7,
			head: dark ? "rgba(230,235,242,0.95)" : "rgba(39,90,128,0.85)",
			tail: dark ? "rgba(230,235,242,0)" : "rgba(39,90,128,0)",
		});
		ctx.drawImage(back, 0, 0, w, h);
		const flame = c.reduced ? 0.9 : 0.86 + 0.14 * Math.sin(t * 5.3) * Math.sin(t * 1.7);
		glow(ctx, dark ? "255,180,100" : "230,130,50", lantern.x, fireY, w * 0.2, (dark ? 0.6 : 0.4) * flame);
		ctx.fillStyle = dark ? "#ffc880" : "#f0a050";
		ctx.globalAlpha = 0.7 + 0.3 * flame;
		ctx.fillRect(lantern.x - lantern.s * 0.12, fireY - lantern.s * 0.1, lantern.s * 0.24, lantern.s * 0.2);
		ctx.globalAlpha = 1;
		// Moths about the lantern
		for (let n = 0; n < 3; n++) {
			const fly = wander(t * 2.4, n * 3.3 + 1);
			glow(
				ctx,
				dark ? "255,236,200" : "120,80,40",
				lantern.x + fly.x * lantern.s * 1.6,
				fireY + fly.y * lantern.s * 1.2,
				2.4,
				0.5 + 0.5 * Math.abs(Math.sin(t * 13 + n)),
			);
		}
		// Hot steel going under every few seconds: a flare in the water, then steam rolling up
		const dip = visit(c, 7, 4.5, 1);
		const glowing = dip ? Math.max(0, 1 - dip.k * 1.6) : 0;
		glow(ctx, dark ? "255,145,80" : "230,110,40", trough.x, waterY, trough.s * 0.45, (c.reduced ? 0.25 : 0.12) + glowing * 0.75, 0.3);
		if (dip) {
			// The blade itself, going in point first
			const sink = Math.min(1, dip.k * 3);
			ctx.save();
			ctx.beginPath();
			ctx.rect(0, 0, w, waterY);
			ctx.clip();
			ctx.strokeStyle = dark ? `rgb(255,${String(Math.round(140 + sink * 60))},90)` : "#d0602a";
			ctx.globalAlpha = 1 - Math.max(0, dip.k - 0.3) * 2;
			ctx.lineWidth = 2;
			ctx.lineCap = "round";
			ctx.beginPath();
			ctx.moveTo(trough.x - trough.s * 0.18, waterY - trough.s * 0.42 + sink * trough.s * 0.3);
			ctx.lineTo(trough.x + trough.s * 0.05, waterY + trough.s * 0.02 + sink * trough.s * 0.3);
			ctx.stroke();
			ctx.restore();
			for (let i = 0; i < 10; i++) {
				const k = Math.max(0, dip.k * 1.4 - i * 0.05);
				if (k <= 0 || k >= 1) continue;
				const sx = trough.x + (hash2(i, dip.run, 91) - 0.5) * trough.s * 0.5 + Math.sin(k * 4 + i) * w * 0.03 + c.gust * k * 20;
				const sy = waterY - k * h * 0.22;
				glow(ctx, dark ? "200,214,232" : "250,252,255", sx, sy, w * (0.05 + k * 0.08), (1 - k) * (dark ? 0.55 : 0.8));
			}
		}
		ctx.globalAlpha = 1;
		fireflies(c, { x0: 0.55, x1: 1, y0: 0.62, y1: 0.8, n: 8, seed: 93, rgb: dark ? "255,145,80" : "200,90,30", size: 1.4, alpha: 0.7 });
		grass(c, { ridge: ground, x0: 0.45, x1: 1.02, n: 22, tall: h * 0.016, color: dark ? "#14202a" : "#3a4a52", alpha: 0.9, seed: 9 });
		reeds(c, { x0: 0.92, x1: 1.02, base: h * 0.9, n: 6, tall: h * 0.09, color: dark ? "#14202a" : "#3a4a52", head: dark ? "#2a2418" : "#5a4a2a", seed: 14 });
		quietLane(c, dark ? 0.5 : 0.8);
	},
};
