import { count, fillParticles, resizeKeep, step, type ParticleState, type Seed } from "../particles.ts";
import { cached, quietLane, createSlot, fillRidge, type Slot } from "./shared.ts";
import { drawFlowers, plantFlowers, type Flower } from "./flowers.ts";
import { drawPetal } from "../sprites.ts";
import { flock, flutter, glow, mod, visit } from "../life.ts";
import { clamp } from "../math.ts";
import { crossHill, type WandererInk } from "./figures.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type FrierenState = ParticleState & { land: Slot; flowers: Array<Flower> };

const WANDERER_DAY: WandererInk = { cloak: "#4a4f7a", fold: "#353a60", staff: "#6b5440", orb: "#fff4cc", orbRgb: "255,226,150" };
const WANDERER_DUSK: WandererInk = { cloak: "#a3aad8", fold: "#6f77ab", staff: "#c8a87e", orb: "#fff6da", orbRgb: "255,236,180" };

/** Petals leave the hill upward and to the left, against the usual fall. */
function petalP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: -7 - rng() * 10,
		vy: -6 - rng() * 10,
		s: 1.8 + rng() * 2.4,
		r: rng() * Math.PI * 2,
		vr: (rng() - 0.5) * 1.6,
		a: 0.4 + rng() * 0.35,
		kind: Math.floor(rng() * 3),
		phase: rng() * Math.PI * 2,
	};
}

/** Now and then a hare crosses the ridge right to left, in hops with a pause between each, sitting up to look round. */
function hare(c: SceneContext, ridge: (x: number) => number, s: number, fur: string, tail: string): void {
	const pass = visit(c, 26, 11, 9);
	if (!pass) return;
	const { ctx, w } = c;
	const HOPS = 14;
	const at = pass.k * HOPS;
	const hop = Math.floor(at);
	const air = Math.min(1, (at - hop) * 2.4);
	const x = w * 1.05 - (w * 0.55 * (hop + air)) / HOPS;
	const lift = Math.sin(air * Math.PI);
	const sit = air >= 1 && hop % 4 === 3 ? Math.min(1, (at - hop - 0.42) * 4) : 0;
	ctx.save();
	ctx.translate(x, ridge(x) - lift * s * 0.6);
	ctx.rotate(-lift * 0.15 + sit * 0.5);
	ctx.fillStyle = fur;
	ctx.beginPath();
	ctx.ellipse(0, -s * 0.32, s * 0.46, s * 0.28, 0, 0, Math.PI * 2);
	ctx.ellipse(-s * 0.42, -s * 0.58, s * 0.2, s * 0.17, 0, 0, Math.PI * 2);
	ctx.ellipse(-s * 0.36, -s * 0.94, s * 0.06, s * 0.24, -0.25 + lift * 0.4, 0, Math.PI * 2);
	ctx.ellipse(-s * 0.28, -s * 0.92, s * 0.06, s * 0.23, 0.1 + lift * 0.4, 0, Math.PI * 2);
	// Legs tucked at rest, stretched out in the air
	ctx.ellipse(s * (0.22 + lift * 0.18), -s * (0.1 - lift * 0.05), s * 0.24, s * 0.09, lift * 0.6, 0, Math.PI * 2);
	ctx.ellipse(-s * (0.3 + lift * 0.2), -s * 0.08, s * 0.14, s * 0.06, -lift * 0.5, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = tail;
	ctx.beginPath();
	ctx.arc(s * 0.44, -s * 0.4, s * 0.09, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

/**
 * 葬送: a hill given over to flowers, far from anywhere, petals lifting off in the wind, butterflies working the near flowers,
 * and now and then a wanderer with a lit staff crossing the ridge.
 */
export const frieren: ScenePainter<FrierenState> = {
	id: "frieren",
	veil: { light: "rgba(241,239,246,0.1)", dark: "rgba(13,16,34,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "花",
	init: (w, h, rng) => ({
		particles: fillParticles(count(h, 26, 44), w, h, rng, petalP),
		w,
		h,
		land: createSlot(),
		flowers: plantFlowers(150, 31, 0.24),
	}),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, petalP, count(h, 26, 44)),
	frame: (s, c) => {
		const { ctx, w, h, dark } = c;
		const ridge = (x: number): number => h * 0.795 - h * 0.15 * Math.sin(clamp(x / w, 0, 1) ** 1.5 * Math.PI * 0.56);
		const petals = dark ? ["#b3a4f2", "#dcd6fa", "#8f9df0"] : ["#8577cf", "#b5a9e6", "#6b7fcb"];

		const land = cached(s.land, c, w, h, (g) => {
			const far = dark ? "#8d93c4" : "#6d70a0";
			fillRidge(g, w, h, far, 0.1, (x) => h * 0.655 - Math.abs(Math.sin(x / 38 + 0.5)) * h * 0.045 - Math.sin(x / 11) * 2);
			fillRidge(g, w, h, far, 0.1, (x) => h * 0.7 - Math.abs(Math.sin(x / 55 + 2)) * h * 0.035);
			g.globalCompositeOperation = "destination-out";
			fillRidge(g, w, h, "#000", 1, ridge);
			g.globalCompositeOperation = "source-over";
			fillRidge(g, w, h, dark ? "#4f8f80" : "#4b8a74", dark ? 0.24 : 0.2, ridge);
		});
		flock(c, { every: 14, length: 10, delay: 2.5, n: 9, y: 0.6, climb: 0.08, span: w * 0.02, color: dark ? "#dcd6fa" : "#5b5f92", alpha: 0.6 });
		ctx.drawImage(land, 0, 0, w, h);
		// Cloud shadow and sun taking turns across the hill
		const sweep = mod((c.reduced ? 6 : c.t) * 0.055, 1) * 1.9 - 0.45;
		glow(ctx, dark ? "8,10,30" : "86,96,150", w * sweep, h * 0.76, w * 0.5, dark ? 0.4 : 0.22, 0.5);
		glow(ctx, dark ? "190,210,255" : "255,246,206", w * (sweep - 0.75), h * 0.75, w * 0.46, dark ? 0.16 : 0.5, 0.5);
		crossHill(c, ridge, w * 0.12, dark ? WANDERER_DUSK : WANDERER_DAY);
		hare(c, ridge, w * 0.06, dark ? "#8a8270" : "#7a6a54", dark ? "#e8e4d8" : "#fbf8f0");
		drawFlowers(c, s.flowers, ridge, { petals, core: dark ? "#efcd74" : "#c79a2e", stem: dark ? "#6fb7a2" : "#3f7a66", alpha: dark ? 0.78 : 0.76 });

		for (const p of s.particles) {
			step(p, c.dt, w, h, 14, c);
			ctx.globalAlpha = p.a * p.z;
			ctx.fillStyle = petals[p.kind] ?? "#8577cf";
			drawPetal(ctx, p.x, p.y, p.s, p.r);
		}
		ctx.globalAlpha = 0.95;
		const wings = dark ? (["#9fb4ff", "#dcd6fa"] as const) : (["#5d7fd6", "#8c6fd0"] as const);
		flutter(c, w * 0.74, h * 0.725, w * 0.19, w * 0.038, 0.6, wings[0], dark ? "#2a3060" : "#2c3470");
		flutter(c, w * 0.86, h * 0.8, w * 0.15, w * 0.03, 3.9, wings[1], dark ? "#4a3f80" : "#4b3a88");
		flutter(c, w * 0.6, h * 0.655, w * 0.15, w * 0.024, 7.2, wings[0], dark ? "#2a3060" : "#2c3470");
		ctx.globalAlpha = 1;
		quietLane(c, dark ? 0.5 : 0.5);
	},
};
