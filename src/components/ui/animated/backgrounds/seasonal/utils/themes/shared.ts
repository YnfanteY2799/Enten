import { gustAt } from "../life.ts";

import type { SceneContext } from "../types.ts";

/**
 * Drawing helpers for the theme scenes.
 *
 * Composition rule: nav labels run down the left of the sidebar and the top half sits behind frosted glass, so each scene
 * keeps one subject right of centre, between about 50% and 88% of the height, and lets only quiet tones cross the labels.
 */

export type Slot = { key: string; canvas: HTMLCanvasElement | null };

export type Point = { x: number; y: number };

export type RoadPoint = Point & { half: number };

export function createSlot(): Slot {
	return { key: "", canvas: null };
}

/** Paint the still part of a scene once and reuse it until the size, pixel ratio or base theme changes. */
export function cached(slot: Slot, c: SceneContext, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
	const scale = c.ctx.getTransform().a || 1;
	const key = `${w}x${h}@${scale}:${c.dark}`;
	if (slot.canvas && slot.key === key) return slot.canvas;
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.ceil(w * scale));
	canvas.height = Math.max(1, Math.ceil(h * scale));
	// In memory, like the scene's own canvas: drawing a GPU canvas onto one that is read back every frame copies it across each time.
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (ctx) {
		ctx.setTransform(scale, 0, 0, scale, 0, 0);
		paint(ctx);
	}
	slot.canvas = canvas;
	slot.key = key;
	return canvas;
}

/** Slow wind lean, about -1 to 1 and up to 2.5 in a gust; still under reduced motion. Neighbouring phases feel the gust one after the other. */
export function lean(c: SceneContext, phase: number, speed = 0.7): number {
	if (c.reduced) return Math.sin(phase) * 0.4;
	return Math.sin(c.t * speed + phase) * 0.7 + Math.sin(c.t * speed * 0.43 + phase * 1.7) * 0.3 + gustAt(c.t - phase * 0.14) * 1.5;
}

/**
 * Thin the finished scene out behind the label column so nav text keeps its contrast. Call it last.
 * Only full-width scenes need it: land, sky and skylines that run under the labels.
 */
export function quietLane(c: SceneContext, strength: number): void {
	const { ctx, w, h } = c;
	const lane = ctx.createLinearGradient(0, 0, w, 0);
	lane.addColorStop(0, `rgba(0,0,0,${strength})`);
	lane.addColorStop(0.5, `rgba(0,0,0,${strength})`);
	lane.addColorStop(0.72, "rgba(0,0,0,0)");
	ctx.save();
	ctx.globalAlpha = 1;
	ctx.globalCompositeOperation = "destination-out";
	ctx.fillStyle = lane;
	ctx.fillRect(0, 0, w, h);
	ctx.restore();
}

/** Fill a ridge line down to the bottom of the layer, fading out so the footer stays clean. */
export function fillRidge(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, alpha: number, ridge: (x: number) => number): void {
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.fillStyle = color;
	ctx.beginPath();
	ctx.moveTo(0, h);
	for (let x = 0; x <= w + 4; x += 4) ctx.lineTo(x, ridge(x));
	ctx.lineTo(w + 4, h);
	ctx.closePath();
	ctx.fill();
	ctx.restore();
}

/**
 * Let a layer melt into the page instead of ending on a cut: each band clears from fully at `from` to nothing at `to`
 * (fractions of the width for `left`, of the height for `top` and `bottom`). Once dithered, the ramp reads as pixels
 * thinning out. Trap: this clears everything already on the context, so call it on a layer of its own (`cached`) or last.
 */
export function dissolve(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
	o: { left?: [number, number]; top?: [number, number]; bottom?: [number, number] },
): void {
	ctx.save();
	ctx.globalAlpha = 1;
	ctx.globalCompositeOperation = "destination-out";
	const band = (x0: number, y0: number, x1: number, y1: number): void => {
		const ramp = ctx.createLinearGradient(x0, y0, x1, y1);
		ramp.addColorStop(0, "rgba(0,0,0,1)");
		ramp.addColorStop(1, "rgba(0,0,0,0)");
		ctx.fillStyle = ramp;
		ctx.fillRect(0, 0, w, h);
	};
	if (o.left) band(w * o.left[0], 0, w * o.left[1], 0);
	if (o.top) band(0, h * o.top[0], 0, h * o.top[1]);
	if (o.bottom) band(0, h * o.bottom[0], 0, h * o.bottom[1]);
	ctx.restore();
}

/** A natural ridge line: three seeded waves on top of each other, so no two hills share a profile. `amp` is in px. */
export function wobble(seed: number, amp: number): (x: number) => number {
	const a = 30 + (seed % 7) * 6;
	return (x) => (Math.sin(x / a + seed) * 0.55 + Math.sin(x / (a * 0.43) + seed * 2.1) * 0.3 + Math.sin(x / (a * 0.17) + seed * 3.7) * 0.15) * amp;
}

/**
 * An irregular pool: an ellipse whose edge wanders, so it reads as a pond dug into the ground rather than a shape laid on it.
 * Leaves the path open for `fill`, `stroke` or `clip`.
 */
export function tracePool(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, seed: number): void {
	ctx.beginPath();
	for (let i = 0; i <= 48; i++) {
		const a = (i / 48) * Math.PI * 2;
		const edge = 1 + Math.sin(a * 3 + seed) * 0.06 + Math.sin(a * 5 + seed * 1.7) * 0.035 + Math.sin(a * 2 + seed * 0.4) * 0.05;
		const x = cx + Math.cos(a) * rx * edge;
		const y = cy + Math.sin(a) * ry * edge;
		if (i === 0) ctx.moveTo(x, y);
		else ctx.lineTo(x, y);
	}
	ctx.closePath();
}

/** Grass tufts along a ridge, three blades each, leaning with the wind. Live, so it moves; keep `n` modest. */
export function grass(
	c: SceneContext,
	o: { ridge: (x: number) => number; x0: number; x1: number; n: number; tall: number; color: string; alpha: number; seed: number },
): void {
	const { ctx, w } = c;
	ctx.save();
	ctx.globalAlpha = o.alpha;
	ctx.strokeStyle = o.color;
	ctx.lineWidth = 1;
	ctx.lineCap = "round";
	ctx.beginPath();
	for (let i = 0; i < o.n; i++) {
		const u = (i + 0.5) / o.n + Math.sin(i * 12.9898 + o.seed) * (0.4 / o.n);
		const x = w * (o.x0 + (o.x1 - o.x0) * u);
		const y = o.ridge(x) + 1;
		const tall = o.tall * (0.6 + 0.4 * Math.abs(Math.sin(i * 7.1 + o.seed)));
		const bend = lean(c, x / 40 + o.seed, 0.9) * tall * 0.35;
		for (const spread of [-0.35, 0, 0.3]) {
			ctx.moveTo(x + spread * tall * 0.3, y);
			ctx.quadraticCurveTo(x + spread * tall * 0.4, y - tall * 0.6, x + spread * tall * 0.7 + bend, y - tall * (1 - Math.abs(spread) * 0.4));
		}
	}
	ctx.stroke();
	ctx.restore();
}

/** Trace a road from its centre line as one closed shape, near end first. */
export function traceRoad(ctx: CanvasRenderingContext2D, road: (u: number) => RoadPoint, steps = 40): void {
	ctx.beginPath();
	for (let i = 0; i <= steps; i++) {
		const p = road(i / steps);
		if (i === 0) ctx.moveTo(p.x - p.half, p.y);
		else ctx.lineTo(p.x - p.half, p.y);
	}
	for (let i = steps; i >= 0; i--) {
		const p = road(i / steps);
		ctx.lineTo(p.x + p.half, p.y);
	}
	ctx.closePath();
}
