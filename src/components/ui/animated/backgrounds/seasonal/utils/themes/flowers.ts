import { clamp, mulberry32 } from "../math.ts";
import { lean } from "./shared.ts";

import type { SceneContext } from "../types.ts";

/** `x`, `s` and `stem` are fractions of the width, `y` (below the ridge) of the height. */
export type Flower = { x: number; y: number; s: number; stem: number; phase: number; tone: number; tilt: number };

export type FlowerInk = { petals: ReadonlyArray<string>; core: string; stem: string; alpha: number };

/** Scatter flowers below a ridge, small at the crest and larger toward the viewer. Sorted back to front. */
export function plantFlowers(n: number, seed: number, depth: number): Array<Flower> {
	const rng = mulberry32(seed);
	const out: Array<Flower> = Array.from({ length: n }, () => {
		const z = rng() ** 1.25;
		return {
			x: rng() * 1.08 - 0.04,
			y: z * depth,
			s: 0.008 + z * 0.021 + rng() * 0.004,
			stem: 0.02 + z * 0.075,
			phase: rng() * 1.2,
			tone: Math.floor(rng() * 3),
			tilt: rng() - 0.5,
		};
	});
	return out.sort((a, b) => a.y - b.y);
}

/** Draw a field. The wind crosses it as a wave, so neighbours lean together. */
export function drawFlowers(c: SceneContext, flowers: ReadonlyArray<Flower>, ridge: (x: number) => number, ink: FlowerInk): void {
	const { ctx, w, h } = c;
	for (const f of flowers) {
		const x = f.x * w;
		const ground = ridge(x) + f.y * h;
		const size = f.s * w;
		const bend = lean(c, f.phase - f.x * 3.4, 0.9) * f.stem * w * 0.34;
		const hx = x + bend + f.tilt * size;
		const hy = ground - f.stem * w;
		// Quiet under the labels, full on the open side
		ctx.globalAlpha = ink.alpha * (0.2 + 0.8 * clamp((f.x - 0.4) / 0.25, 0, 1));
		ctx.strokeStyle = ink.stem;
		ctx.lineWidth = Math.max(0.5, size * 0.16);
		ctx.beginPath();
		ctx.moveTo(x, ground);
		ctx.quadraticCurveTo(x, ground - f.stem * w * 0.55, hx, hy);
		ctx.stroke();
		ctx.fillStyle = ink.petals[f.tone] ?? ink.core;
		ctx.beginPath();
		for (let i = 0; i < 5; i++) {
			const a = f.phase + f.tilt + (i * Math.PI * 2) / 5;
			const px = hx + Math.cos(a) * size * 0.55;
			const py = hy + Math.sin(a) * size * 0.4;
			const turn = Math.atan2(Math.sin(a) * 0.72, Math.cos(a));
			ctx.moveTo(px + Math.cos(turn) * size * 0.52, py + Math.sin(turn) * size * 0.52);
			ctx.ellipse(px, py, size * 0.52, size * 0.3, turn, 0, Math.PI * 2);
		}
		ctx.fill();
		if (size > 3) {
			ctx.fillStyle = ink.core;
			ctx.beginPath();
			ctx.arc(hx, hy, size * 0.2, 0, Math.PI * 2);
			ctx.fill();
		}
	}
	ctx.globalAlpha = 1;
}
