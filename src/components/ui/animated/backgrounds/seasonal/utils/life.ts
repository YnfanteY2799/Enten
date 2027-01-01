import { hash2 } from "./math.ts";

import type { SceneContext } from "./types.ts";

/**
 * What keeps the scenes alive: gusts every part of a scene answers together, visitors that come and go, and small
 * drifting things.
 *
 * Everything here is worked out from the clock alone, with no state to keep or resize. Under reduced motion there
 * are no gusts and no visitors, and whatever drifts is painted once, in place.
 */

const GUST_EVERY = 11;
const GUST_LENGTH = 4.6;

const TAU = Math.PI * 2;

/** Remainder that stays positive, for things that wrap round the layer in either direction. */
export function mod(n: number, span: number): number {
	return ((n % span) + span) % span;
}

/** The passing gust, -1 to 1 (right is positive) and 0 between gusts. A later `t` downwind makes it sweep across. */
export function gustAt(t: number): number {
	const clock = t + 7.5;
	const run = Math.floor(clock / GUST_EVERY);
	const k = (clock - run * GUST_EVERY) / GUST_LENGTH;
	if (k >= 1) return 0;
	const side = hash2(run, 9, 12) < 0.4 ? 1 : -1;
	return side * (0.6 + 0.4 * hash2(run, 3, 71)) * Math.sin(k * Math.PI) ** 1.5;
}

export type Visit = { k: number; run: number };

/** Something that comes by every `every` seconds and stays for `length`: how far through it is, or null while away. */
export function visit(c: SceneContext, every: number, length: number, delay = 0): Visit | null {
	const clock = c.t - delay;
	if (c.reduced || clock < 0) return null;
	const k = (clock % every) / length;
	return k < 1 ? { k, run: Math.floor(clock / every) } : null;
}

/** How lit a neon tube is: steady, with a short stutter every `every` seconds. Two dips at most, so it never strobes. */
export function tube(c: SceneContext, every: number, delay: number): number {
	const fault = visit(c, every, 0.9, delay);
	const steady = 0.94 + 0.06 * Math.sin(c.t * 1.7 + delay);
	return fault && ((fault.k > 0.1 && fault.k < 0.3) || (fault.k > 0.55 && fault.k < 0.7)) ? 0.22 : steady;
}

/** An aimless path, about -1 to 1 on both axes, that never visibly repeats. */
export function wander(t: number, seed: number): { x: number; y: number } {
	return {
		x: Math.sin(t * 0.61 + seed) * 0.55 + Math.sin(t * 0.37 + seed * 2.3) * 0.45,
		y: Math.cos(t * 0.53 + seed * 1.7) * 0.5 + Math.sin(t * 0.83 + seed * 0.9) * 0.4,
	};
}

const GLOWS = new Map<string, HTMLCanvasElement>();
const GLOW_SIZE = 64;

/** A soft round light. `rgb` is "r,g,b". Each colour is painted once and stamped, which is far cheaper than a gradient per light. */
export function glow(ctx: CanvasRenderingContext2D, rgb: string, x: number, y: number, r: number, alpha: number, squash = 1): void {
	if (alpha <= 0.01 || r <= 0) return;
	let stamp = GLOWS.get(rgb);
	if (!stamp) {
		stamp = document.createElement("canvas");
		stamp.width = GLOW_SIZE;
		stamp.height = GLOW_SIZE;
		// In memory, like the scene's canvas it is stamped on.
		const g = stamp.getContext("2d", { willReadFrequently: true });
		const half = GLOW_SIZE / 2;
		const light = g?.createRadialGradient(half, half, 0, half, half, half);
		light?.addColorStop(0, `rgba(${rgb},1)`);
		light?.addColorStop(0.3, `rgba(${rgb},0.42)`);
		light?.addColorStop(1, `rgba(${rgb},0)`);
		if (g && light) {
			g.fillStyle = light;
			g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
		}
		GLOWS.set(rgb, stamp);
	}
	ctx.globalAlpha = Math.min(1, alpha);
	ctx.drawImage(stamp, x - r, y - r * squash, r * 2, r * 2 * squash);
	ctx.globalAlpha = 1;
}

type Region = { x0: number; x1: number; y0: number; y1: number };

/** Fireflies wandering in a region (fractions of the layer), each glowing and going dark on its own clock. */
export function fireflies(c: SceneContext, o: Region & { n: number; seed: number; rgb: string; size: number; alpha?: number }): void {
	const { ctx, w, h, t } = c;
	for (let i = 0; i < o.n; i++) {
		const path = wander(t * 0.9, i * 5.1 + o.seed);
		const x = w * (o.x0 + (o.x1 - o.x0) * hash2(i, 1, o.seed)) + path.x * w * 0.09 + c.gust * 14;
		const y = h * (o.y0 + (o.y1 - o.y0) * hash2(i, 2, o.seed)) + path.y * w * 0.07;
		const lit = Math.max(0, Math.sin(t * (0.9 + hash2(i, 3, o.seed) * 0.8) + i * 2.1)) ** 1.6;
		glow(ctx, o.rgb, x, y, o.size * 4.2, lit * (o.alpha ?? 0.9));
		glow(ctx, o.rgb, x, y, o.size * 1.3, lit * (o.alpha ?? 0.9));
	}
}

/** Stars that flare up one at a time: four short rays and a core. */
export function twinkles(c: SceneContext, o: Region & { n: number; seed: number; color: string; size: number }): void {
	const { ctx, w, h, t } = c;
	ctx.fillStyle = o.color;
	for (let i = 0; i < o.n; i++) {
		const flare = Math.max(0, Math.sin(t * (0.55 + hash2(i, 3, o.seed) * 0.6) + i * 2.7)) ** 5;
		if (flare < 0.04) continue;
		const x = w * (o.x0 + (o.x1 - o.x0) * hash2(i, 1, o.seed));
		const y = h * (o.y0 + (o.y1 - o.y0) * hash2(i, 2, o.seed));
		const r = o.size * (0.6 + hash2(i, 4, o.seed) * 0.8) * (0.5 + flare);
		ctx.globalAlpha = flare * 0.9;
		ctx.beginPath();
		for (let p = 0; p < 8; p++) {
			const a = (p * TAU) / 8;
			const d = p % 2 === 0 ? r * 2.4 : r * 0.42;
			ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
		}
		ctx.fill();
	}
	ctx.globalAlpha = 1;
}

type FloaterOptions = { n: number; seed: number; vx: number; vy: number; from: number; to: number };

/** Leaves, flakes, embers: things carried across the whole layer at `vx`, `vy` px/s, swaying and caught by the gusts. */
export function floaters(c: SceneContext, o: FloaterOptions, draw: (x: number, y: number, size: number, turn: number, i: number) => void): void {
	const { w, h, t } = c;
	for (let i = 0; i < o.n; i++) {
		const pace = 0.65 + hash2(i, 5, o.seed) * 0.7;
		const sway = Math.sin(t * 0.8 * pace + i * 1.9) * 9;
		const x = mod(hash2(i, 1, o.seed) * (w + 40) + o.vx * pace * t + sway + c.gust * 34 * pace, w + 40) - 20;
		const y = mod(hash2(i, 2, o.seed) * (h + 40) + o.vy * pace * t, h + 40) - 20;
		draw(x, y, o.from + (o.to - o.from) * hash2(i, 3, o.seed), i * 1.3 + t * (0.6 + pace * 0.7) * (i % 2 === 0 ? 1 : -1), i);
	}
}

/** Adds one distant bird to the current path: two wing strokes. `flap` runs -1 to 1. */
export function strokeBird(ctx: CanvasRenderingContext2D, x: number, y: number, span: number, flap: number): void {
	ctx.moveTo(x - span, y - span * 0.28 - flap * span * 0.45);
	ctx.quadraticCurveTo(x - span * 0.42, y - span * 0.5 - flap * span * 0.12, x, y);
	ctx.quadraticCurveTo(x + span * 0.42, y - span * 0.5 - flap * span * 0.12, x + span, y - span * 0.28 - flap * span * 0.45);
}

type FlockOptions = { every: number; length: number; delay: number; n: number; y: number; climb: number; span: number; color: string; alpha: number };

/** A loose V of birds crossing the sky, from either side. `y` and `climb` are fractions of the height. */
export function flock(c: SceneContext, o: FlockOptions): void {
	const pass = visit(c, o.every, o.length, o.delay);
	if (!pass) return;
	const { ctx, w, h, t } = c;
	const side = hash2(pass.run, 4, o.n) < 0.5 ? 1 : -1;
	const reach = (o.n * o.span * 1.8) / w;
	const head = side > 0 ? -0.05 + pass.k * (1.1 + reach) : 1.05 - pass.k * (1.1 + reach);
	ctx.save();
	ctx.strokeStyle = o.color;
	ctx.globalAlpha = o.alpha;
	ctx.lineWidth = Math.max(0.9, o.span * 0.19);
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.beginPath();
	for (let i = 0; i < o.n; i++) {
		const rank = Math.ceil(i / 2);
		const loose = hash2(i, pass.run, 8);
		const x = w * head - side * rank * o.span * 2.7 + loose * o.span * 1.2;
		const y = h * (o.y - o.climb * pass.k) + (i % 2 === 0 ? 1 : -1) * rank * o.span * 1.1 + Math.sin(t * 1.1 + i) * o.span * 0.5 + loose * o.span;
		const beat = 0.35 + 0.65 * Math.max(0, Math.sin(t * 0.9 + i * 0.8));
		strokeBird(ctx, x, y, o.span * (0.85 + loose * 0.3), Math.sin(t * (9 + loose * 2) + i * 1.3) * beat);
	}
	ctx.stroke();
	ctx.restore();
}

/** A butterfly seen from above. `open` is how far the wings are spread, 0 to 1. */
export function drawButterfly(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, turn: number, open: number, wing: string, edge: string): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(turn);
	for (const side of [-1, 1]) {
		ctx.save();
		ctx.scale(side * (0.18 + 0.82 * open), 1);
		ctx.fillStyle = wing;
		ctx.beginPath();
		ctx.moveTo(0, -s * 0.1);
		ctx.bezierCurveTo(s * 0.35, -s * 0.95, s * 1.15, -s * 0.85, s * 0.95, -s * 0.2);
		ctx.bezierCurveTo(s * 0.85, s * 0.05, s * 0.3, s * 0.08, 0, s * 0.05);
		ctx.bezierCurveTo(s * 0.45, s * 0.05, s * 0.8, s * 0.35, s * 0.55, s * 0.7);
		ctx.bezierCurveTo(s * 0.35, s * 0.9, s * 0.1, s * 0.5, 0, s * 0.25);
		ctx.fill();
		ctx.fillStyle = edge;
		ctx.beginPath();
		ctx.ellipse(s * 0.78, -s * 0.5, s * 0.16, s * 0.1, 0.6, 0, TAU);
		ctx.ellipse(s * 0.42, s * 0.48, s * 0.1, s * 0.07, 0.3, 0, TAU);
		ctx.fill();
		ctx.restore();
	}
	ctx.fillStyle = edge;
	ctx.beginPath();
	ctx.ellipse(0, s * 0.05, s * 0.07, s * 0.38, 0, 0, TAU);
	ctx.fill();
	ctx.restore();
}

/** A butterfly fluttering about a point: beats, then short glides. */
export function flutter(c: SceneContext, x: number, y: number, reach: number, s: number, seed: number, wing: string, edge: string): void {
	const at = wander(c.t * 1.15, seed);
	const next = wander(c.t * 1.15 + 0.05, seed);
	const beat = c.reduced ? 0.8 : Math.abs(Math.sin(c.t * 8.5 + seed)) * (Math.sin(c.t * 0.9 + seed) > -0.5 ? 1 : 0.35) + 0.1;
	drawButterfly(
		c.ctx,
		x + at.x * reach + c.gust * 12,
		y + at.y * reach * 0.7 + Math.sin(c.t * 8.5 + seed) * 1.2,
		s,
		(next.x - at.x) * 9,
		Math.min(1, beat),
		wing,
		edge,
	);
}

type DragonflyOptions = { x: number; y: number; reach: number; s: number; seed: number; body: string; wing: string };

/** A dragonfly: holds still in the air, then darts to a new spot nearby, every couple of seconds. Faces where it last went. */
export function dragonfly(c: SceneContext, o: DragonflyOptions): void {
	const { ctx, t } = c;
	const clock = c.reduced ? 0.5 : t / (1.6 + hash2(1, 2, o.seed) * 1.2) + o.seed;
	const run = Math.floor(clock);
	const spot = (n: number): { x: number; y: number } => ({
		x: o.x + (hash2(n, 1, o.seed) - 0.5) * 2 * o.reach,
		y: o.y + (hash2(n, 2, o.seed) - 0.5) * o.reach * 0.7,
	});
	const from = spot(run - 1);
	const to = spot(run);
	const dash = 1 - (1 - Math.min(1, (clock - run) / 0.14)) ** 3;
	const x = from.x + (to.x - from.x) * dash + Math.sin(t * 3.1 + o.seed) * 1.1;
	const y = from.y + (to.y - from.y) * dash + Math.sin(t * 4.3 + o.seed) * 0.9;
	const s = o.s;
	const base = ctx.globalAlpha;
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(to.x >= from.x ? 1 : -1, 1);
	// Wings blur into pale paddles; they flicker rather than beat
	ctx.globalAlpha = base * (c.reduced ? 0.55 : 0.4 + 0.25 * Math.abs(Math.sin(t * 37 + o.seed)));
	ctx.fillStyle = o.wing;
	ctx.beginPath();
	for (const [dx, tilt] of [
		[0.16, 0.35],
		[-0.06, -0.3],
	] as const) {
		ctx.ellipse(s * dx, -s * 0.05, s * 0.5, s * 0.1, -tilt, 0, TAU);
		ctx.ellipse(s * dx, -s * 0.05, s * 0.5, s * 0.1, Math.PI + tilt, 0, TAU);
	}
	ctx.fill();
	ctx.globalAlpha = base;
	ctx.strokeStyle = o.body;
	ctx.lineWidth = Math.max(1, s * 0.09);
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(s * 0.3, 0);
	ctx.lineTo(-s * 0.95, s * 0.04);
	ctx.stroke();
	ctx.fillStyle = o.body;
	ctx.beginPath();
	ctx.arc(s * 0.36, 0, s * 0.1, 0, TAU);
	ctx.fill();
	ctx.restore();
}

type MeteorOptions = { every: number; length: number; delay: number; head: string; tail: string };

/** One shooting star, on a different line every time. `tail` is the transparent form of `head`. */
export function meteor(c: SceneContext, o: MeteorOptions): void {
	const pass = visit(c, o.every, o.length, o.delay);
	if (!pass) return;
	const { ctx, w, h } = c;
	const { k, run } = pass;
	const reach = w * (0.5 + hash2(run, 1, 13) * 0.3);
	const x = w * (0.72 + hash2(run, 2, 5) * 0.4) - reach * k;
	const y = h * (0.41 + hash2(run, 3, 9) * 0.12) + reach * 0.5 * k;
	const long = w * 0.26 * Math.min(1, k * 3);
	const streak = ctx.createLinearGradient(x, y, x + long, y - long * 0.5);
	streak.addColorStop(0, o.head);
	streak.addColorStop(1, o.tail);
	ctx.save();
	ctx.globalAlpha = Math.sin(k * Math.PI);
	ctx.strokeStyle = streak;
	ctx.lineWidth = 1.6;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(x + long, y - long * 0.5);
	ctx.stroke();
	ctx.restore();
}

/** A cat sitting with its back to us, tail flicking and ears turning. `y` is the ground, `s` its height. */
export function drawCat(c: SceneContext, x: number, y: number, s: number, color: string, eyes?: string): void {
	const { ctx, t } = c;
	const flick = Math.sin(t * 1.3) * 0.5 + Math.sin(t * 3.1) * 0.25 * Math.max(0, Math.sin(t * 0.4));
	// Now and then it looks to one side
	const look = c.reduced ? 0 : Math.max(-1, Math.min(1, Math.sin(t * 0.33) * 3)) * 0.05;
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(s, s);
	ctx.fillStyle = color;
	ctx.strokeStyle = color;
	ctx.lineCap = "round";
	ctx.lineWidth = 0.085;
	ctx.beginPath();
	ctx.moveTo(0.2, -0.05);
	ctx.bezierCurveTo(0.5, 0.02, 0.62, -0.18, 0.55 + flick * 0.16, -0.42 - Math.abs(flick) * 0.1);
	ctx.stroke();
	ctx.beginPath();
	ctx.moveTo(-0.15, -0.6);
	ctx.bezierCurveTo(-0.4, -0.35, -0.36, 0, -0.24, 0);
	ctx.lineTo(0.24, 0);
	ctx.bezierCurveTo(0.36, 0, 0.4, -0.35, 0.15, -0.6);
	ctx.fill();
	ctx.translate(look, 0);
	ctx.beginPath();
	ctx.ellipse(0, -0.7, 0.215, 0.185, 0, 0, TAU);
	ctx.moveTo(-0.2, -0.74);
	ctx.lineTo(-0.19 - look * 0.3, -1);
	ctx.lineTo(-0.04, -0.85);
	ctx.moveTo(0.2, -0.74);
	ctx.lineTo(0.19 - look * 0.3, -1);
	ctx.lineTo(0.04, -0.85);
	ctx.fill();
	if (eyes !== undefined) {
		// A slow blink every few seconds
		const open = c.reduced ? 1 : Math.min(1, Math.abs(Math.sin(t * 0.55)) * 14);
		ctx.fillStyle = eyes;
		ctx.beginPath();
		ctx.ellipse(-0.085, -0.7, 0.045, 0.055 * open, 0, 0, TAU);
		ctx.ellipse(0.085, -0.7, 0.045, 0.055 * open, 0, 0, TAU);
		ctx.fill();
	}
	ctx.restore();
}
