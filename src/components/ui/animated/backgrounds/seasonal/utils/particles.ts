/** Particle and hanging-scroll helpers shared by the calendar and theme scenes. */

import { INK_FONT, clamp } from "./math.ts";

import type { SceneContext } from "./types.ts";

export type P = {
	x: number;
	y: number;
	s: number;
	r: number;
	a: number;
	vx: number;
	vy: number;
	vr: number;
	kind: number;
	phase: number;
	/** 0.35 back, 1 front — used for parallax and draw order. */
	z: number;
};

export type Seed = Omit<P, "z"> & { z?: number };

export function count(h: number, min: number, max: number): number {
	return Math.round(clamp(min + ((max - min) * h) / 900, min, max));
}

function wrap(p: P, w: number, h: number, pad: number): void {
	if (p.x < -pad) p.x = w + pad;
	if (p.x > w + pad) p.x = -pad;
	if (p.y < -pad) p.y = h + pad;
	if (p.y > h + pad) p.y = -pad;
}

export function withDepth(p: Omit<P, "z"> & { z?: number }, rng: () => number): P {
	if (typeof p.z === "number") return p as P;
	const roll = rng();
	return { ...p, z: roll < 0.3 ? 0.38 : roll < 0.65 ? 0.7 : 1 };
}

export function step(p: P, dt: number, w: number, h: number, pad: number, c?: SceneContext): void {
	const z = p.z || 1;
	const wind = c && !c.reduced ? c.wind * z : 0;
	const sway = c && !c.reduced ? Math.sin(c.t * 0.9 + p.phase) * 5 * z : 0;
	p.x += (p.vx * z + wind + sway) * dt;
	p.y += p.vy * z * dt;
	p.r += p.vr * dt;
	if (c?.pointer.inside && !c.reduced) {
		const dx = p.x - c.pointer.x;
		const dy = p.y - c.pointer.y;
		const d2 = dx * dx + dy * dy;
		const radius = 78;
		if (d2 < radius * radius && d2 > 0.25) {
			const d = Math.sqrt(d2);
			const force = (1 - d / radius) * 110 * z;
			p.x += (dx / d) * force * dt;
			p.y += (dy / d) * force * dt;
		}
	}
	wrap(p, w, h, pad);
}

export function fillParticles(
	n: number,
	w: number,
	h: number,
	rng: () => number,
	make: (rng: () => number, w: number, h: number) => Omit<P, "z"> & { z?: number },
): Array<P> {
	const out: Array<P> = [];
	for (let i = 0; i < n; i++) out.push(withDepth(make(rng, w, h), rng));
	out.sort((a, b) => a.z - b.z);
	return out;
}

export function resizeKeep<S extends { w: number; h: number; particles: Array<P> }>(
	state: S,
	w: number,
	h: number,
	rng: () => number,
	make: (rng: () => number, w: number, h: number) => Omit<P, "z"> & { z?: number },
	n: number,
): void {
	const sx = w / Math.max(1, state.w);
	const sy = h / Math.max(1, state.h);
	for (const p of state.particles) {
		p.x *= sx;
		p.y *= sy;
	}
	state.w = w;
	state.h = h;
	while (state.particles.length < n) state.particles.push(withDepth(make(rng, w, h), rng));
	if (state.particles.length > n) state.particles.length = n;
}

/** `at` is the centre as a fraction of the width. */
export function paintKanji(c: SceneContext, ch: string, color: string, alpha: number, at = 0.52): void {
	const { ctx, w, h, t, reduced } = c;
	const a = reduced ? alpha : alpha * (0.88 + 0.12 * Math.sin(t * 0.35));
	const size = Math.round(Math.min(w * 0.72, 96));
	const x = w * at;
	const y = h * 0.62;
	ctx.save();
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font = `700 ${size}px ${INK_FONT}`;
	ctx.fillStyle = color;
	ctx.globalAlpha = Math.min(0.18, a);
	ctx.fillText(ch, x + 0.7, y + 0.8);
	ctx.globalAlpha = Math.min(0.32, a * 1.7);
	ctx.fillText(ch, x, y);
	ctx.restore();
}

export type ParticleState = { particles: Array<P>; w: number; h: number };
