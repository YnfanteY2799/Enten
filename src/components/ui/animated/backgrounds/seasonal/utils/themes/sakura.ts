import { count, fillParticles, resizeKeep, step, type ParticleState, type Seed } from "../particles.ts";
import { cached, createSlot, dissolve, fillRidge, lean, wobble, type Point, type Slot } from "./shared.ts";
import { drawPetal } from "../sprites.ts";
import { flutter, mod, visit } from "../life.ts";
import { hash2, mulberry32 } from "../math.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

/** `perch` is the spot on the main limb the bird comes down on, set when the bough is painted. */
type SakuraState = ParticleState & { bough: Slot; land: Slot; perch: Point };

/** The river under the bough: its two banks, as heights at `x`. */
function riverBanks(w: number, h: number): { far: (x: number) => number; near: (x: number) => number } {
	const farLine = wobble(6, 2);
	const nearLine = wobble(15, 2.5);
	// The river comes toward us from the left, widening and bending as it nears
	const bend = (x: number): number => Math.sin((x / w) * Math.PI * 1.1 + 0.4) * h * 0.012;
	return {
		far: (x) => h * 0.85 - (x / w) * h * 0.012 + farLine(x) + bend(x),
		near: (x) => h * 0.858 + (x / w) * h * 0.045 + nearLine(x) + bend(x),
	};
}

/** Far hills with trees in flower, the river between its banks, and the near bank. */
function paintRiver(g: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
	const { far, near } = riverBanks(w, h);
	const hills = wobble(9, h * 0.014);
	fillRidge(g, w, h, dark ? "#2a2028" : "#c8b4bc", dark ? 0.75 : 0.4, (x) => h * 0.78 + hills(x));
	// Trees in flower along the far bank: soft pink crowns
	for (let i = 0; i < 13; i++) {
		const x = w * (0.44 + (i / 12) * 0.58) + hash2(i, 1, 9) * w * 0.04;
		const r = w * (0.018 + hash2(i, 2, 9) ** 2 * 0.04);
		g.globalAlpha = dark ? 0.6 : 0.5;
		g.fillStyle = hash2(i, 3, 9) < 0.5 ? (dark ? "#8a4a62" : "#e8b4c6") : dark ? "#6a3a50" : "#dca0b4";
		g.beginPath();
		g.arc(x, far(x) - r * (0.6 + hash2(i, 4, 9) * 1.2), r, 0, Math.PI * 2);
		g.fill();
	}
	g.globalAlpha = 1;
	fillRidge(g, w, h, dark ? "#1e1a1e" : "#b8b0a0", dark ? 0.85 : 0.35, far);
	const water = g.createLinearGradient(0, h * 0.84, 0, h * 0.91);
	water.addColorStop(0, dark ? "#26344a" : "#b8d0dc");
	water.addColorStop(1, dark ? "#141c2a" : "#8ab0c4");
	g.globalAlpha = dark ? 0.85 : 0.45;
	g.fillStyle = water;
	g.beginPath();
	for (let x = 0; x <= w + 4; x += 4) g.lineTo(x, far(x) + 2);
	for (let x = w + 4; x >= 0; x -= 4) g.lineTo(x, near(x));
	g.fill();
	g.globalAlpha = 1;
	fillRidge(g, w, h, dark ? "#1a1418" : "#a8a090", dark ? 0.9 : 0.35, near);
	dissolve(g, w, h, { left: [0.3, 0.56], bottom: [1, 0.94] });
}

/** Petals that came down on the water drift downstream in little rafts, rocking on the current. */
function petalRafts(c: SceneContext, petal: string): void {
	const { ctx, w, h, t } = c;
	const { far, near } = riverBanks(w, h);
	ctx.fillStyle = petal;
	for (let i = 0; i < 5; i++) {
		const x = w * 1.1 - mod(hash2(i, 1, 17) * w * 0.7 + (c.reduced ? 0 : t) * w * (0.012 + hash2(i, 2, 17) * 0.008), w * 0.7);
		const y = far(x) + (near(x) - far(x)) * (0.25 + hash2(i, 3, 17) * 0.55) + Math.sin(t * 1.3 + i) * 0.8;
		ctx.globalAlpha = Math.min(1, (x - w * 0.4) / (w * 0.1)) * 0.85;
		for (let p = 0; p < 6; p++) drawPetal(ctx, x + (hash2(i, p, 5) - 0.5) * w * 0.05, y + (hash2(i, p, 6) - 0.5) * 2.5, w * 0.009, p * 1.3 + t * 0.2);
	}
	// A glint running with the current
	ctx.fillStyle = c.dark ? "#d8e4f0" : "#ffffff";
	for (let i = 0; i < 6; i++) {
		const on = Math.max(0, Math.sin(t * (0.9 + hash2(i, 4, 17)) + i * 2.1)) ** 2;
		const x = w * (0.5 + hash2(i, 5, 17) * 0.5) - mod(t * 6, w * 0.1);
		ctx.globalAlpha = on * (c.dark ? 0.5 : 0.85);
		ctx.fillRect(x, far(x) + (near(x) - far(x)) * hash2(i, 6, 17), w * 0.03, 1);
	}
	ctx.globalAlpha = 1;
}

function petalP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: -5 - rng() * 9,
		vy: 9 + rng() * 13,
		s: 2.6 + rng() * 3,
		r: rng() * Math.PI * 2,
		vr: (rng() - 0.5) * 1.4,
		a: 0.35 + rng() * 0.35,
		kind: 0,
		phase: rng() * Math.PI * 2,
	};
}

function blossom(ctx: CanvasRenderingContext2D, p: Point, size: number, rot: number, fill: string, core: string): void {
	ctx.save();
	ctx.translate(p.x, p.y);
	ctx.rotate(rot);
	ctx.scale(1, 0.86);
	ctx.fillStyle = fill;
	for (let i = 0; i < 5; i++) {
		ctx.save();
		ctx.rotate((i * Math.PI * 2) / 5);
		// Notched petal
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.bezierCurveTo(-size * 0.62, -size * 0.4, -size * 0.42, -size, -size * 0.1, -size);
		ctx.lineTo(0, -size * 0.84);
		ctx.lineTo(size * 0.1, -size);
		ctx.bezierCurveTo(size * 0.42, -size, size * 0.62, -size * 0.4, 0, 0);
		ctx.fill();
		ctx.restore();
	}
	ctx.fillStyle = core;
	ctx.strokeStyle = core;
	ctx.lineWidth = 0.5;
	for (let i = 0; i < 5; i++) {
		const a = (i * Math.PI * 2) / 5 + 0.6;
		ctx.beginPath();
		ctx.moveTo(0, 0);
		ctx.lineTo(Math.cos(a) * size * 0.4, Math.sin(a) * size * 0.4);
		ctx.stroke();
	}
	ctx.beginPath();
	ctx.arc(0, 0, size * 0.14, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

function paintBough(ctx: CanvasRenderingContext2D, w: number, h: number, dark: boolean): Point {
	const rng = mulberry32(73);
	const bark = dark ? "#8a6f74" : "#5b4147";
	const fills = dark ? ["#f3b3c9", "#e58daf", "#c96f93"] : ["#e9a3ba", "#d67d9b", "#bd5c80"];
	const core = dark ? "#8e2f52" : "#8a2a4c";
	const tips: Array<Point> = [];
	const perch: Point = { x: w * 0.85, y: h * 0.53 };

	// Grow a limb in short crooked steps, thinning as it goes. Limbs droop, and steer back before they reach the labels.
	const grow = (x: number, y: number, angle: number, width: number, steps: number, depth: number): void => {
		let a = angle;
		let px = x;
		let py = y;
		for (let i = 0; i < steps; i++) {
			const len = w * (0.055 + rng() * 0.025);
			a += (rng() - 0.5) * 0.5 + (Math.PI * 0.56 - a) * (px < w * 0.7 ? 0.6 : 0.07);
			const nx = px + Math.cos(a) * len;
			const ny = py + Math.sin(a) * len;
			ctx.lineWidth = Math.max(0.7, width * (1 - (i / steps) * 0.7));
			ctx.beginPath();
			ctx.moveTo(px, py);
			ctx.lineTo(nx, ny);
			ctx.stroke();
			px = nx;
			py = ny;
			if (depth === 0 && i === 2) Object.assign(perch, { x: px, y: py });
			if (depth > 0 ? i > 0 || rng() < 0.5 : i > steps * 0.55) tips.push({ x: px, y: py });
			// Forks alternate sides, the way buds do
			if (depth < 2 && i > 0 && i % 2 === 1)
				grow(px, py, a + (i % 4 === 1 ? -1 : 1) * (0.55 + rng() * 0.35), width * 0.5, Math.max(2, Math.round((steps - i) * 0.6)), depth + 1);
		}
	};
	ctx.strokeStyle = bark;
	ctx.lineCap = "round";
	grow(w + 6, h * 0.5, Math.PI * 0.78, 6.5, 10, 0);

	const flowers = tips.flatMap((tip) =>
		Array.from({ length: rng() < 0.5 ? 2 : 1 }, () => ({
			x: tip.x + (rng() - 0.5) * w * 0.07,
			y: tip.y + (rng() - 0.5) * w * 0.07,
			s: w * (0.017 + rng() * 0.019),
		})),
	);
	flowers.sort((a, b) => a.s - b.s);
	for (const f of flowers) blossom(ctx, f, f.s, rng() * Math.PI * 2, fills[f.s > w * 0.029 ? 0 : f.s > w * 0.022 ? 1 : 2] ?? "#d67d9b", core);
	return perch;
}

/** A white-eye (メジロ), the small green bird that comes for the blossom. Faces left; `wing` above 0 spreads the wings. */
function drawMejiro(c: SceneContext, x: number, y: number, s: number, face: number, dip: number, wing: number): void {
	const { ctx, dark } = c;
	const green = dark ? "#a9ba5c" : "#8a9c3c";
	const back = dark ? "#8a9a48" : "#6c7d2c";
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(face, 1);
	ctx.rotate(-dip * 0.6);
	ctx.strokeStyle = dark ? "#cbb9b4" : "#4a3a38";
	ctx.lineWidth = s * 0.05;
	if (wing <= 0) {
		ctx.beginPath();
		ctx.moveTo(-s * 0.05, -s * 0.15);
		ctx.lineTo(-s * 0.08, 0);
		ctx.moveTo(s * 0.12, -s * 0.15);
		ctx.lineTo(s * 0.1, 0);
		ctx.stroke();
	}
	ctx.fillStyle = back;
	ctx.beginPath();
	ctx.moveTo(s * 0.36, -s * 0.4);
	ctx.lineTo(s * 0.98, -s * 0.16);
	ctx.lineTo(s * 0.9, -s * 0.02);
	ctx.lineTo(s * 0.3, -s * 0.18);
	ctx.fill();
	ctx.fillStyle = dark ? "#e8e4cf" : "#f2efdc";
	ctx.beginPath();
	ctx.ellipse(s * 0.06, -s * 0.34, s * 0.4, s * 0.25, 0.22, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = green;
	ctx.beginPath();
	ctx.ellipse(s * 0.1, -s * 0.42, s * 0.4, s * 0.2, 0.24, 0, Math.PI * 2);
	ctx.ellipse(-s * 0.24, -s * 0.58, s * 0.22, s * 0.2, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = back;
	ctx.beginPath();
	if (wing > 0) ctx.ellipse(s * 0.16, -s * (0.45 + wing * 0.3), s * 0.2, s * (0.12 + wing * 0.42), 0.35, 0, Math.PI * 2);
	else ctx.ellipse(s * 0.2, -s * 0.36, s * 0.32, s * 0.12, 0.34, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = dark ? "#2c2422" : "#3a2f2c";
	ctx.beginPath();
	ctx.moveTo(-s * 0.43, -s * 0.62);
	ctx.lineTo(-s * 0.66, -s * 0.53);
	ctx.lineTo(-s * 0.42, -s * 0.52);
	ctx.fill();
	ctx.fillStyle = "#fffdf6";
	ctx.beginPath();
	ctx.arc(-s * 0.3, -s * 0.61, s * 0.085, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = "#1c1614";
	ctx.beginPath();
	ctx.arc(-s * 0.31, -s * 0.61, s * 0.048, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

/** It flies in, hops about and pecks at the blossom, then goes; petals come loose as it lands and as it leaves. */
function birdOnBough(c: SceneContext, perch: Point, petal: string): void {
	const STAY = 15;
	const pass = visit(c, 23, STAY + 4, 2.5);
	if (!pass) return;
	const { ctx, w, h, t } = c;
	const age = pass.k * (STAY + 4);
	const s = w * 0.07;
	ctx.fillStyle = petal;
	for (const [burst, n] of [
		[1.2, 9],
		[STAY - 1, 7],
	] as const) {
		for (let i = 0; i < n; i++) {
			const k = (age - burst - i * 0.05) / 4;
			if (k <= 0 || k >= 1) continue;
			ctx.globalAlpha = (1 - k) * 0.85;
			const drift = (hash2(i, n, 3) - 0.5) * w * 0.28;
			drawPetal(ctx, perch.x + drift * (0.35 + k) + Math.sin(k * 9 + i) * 7, perch.y + k ** 1.2 * h * 0.24, w * (0.011 + hash2(i, 7, 3) * 0.008), k * 6 + i);
		}
	}
	ctx.globalAlpha = 0.95;
	if (age < 1.2 || age > STAY - 1) {
		const k = age < 1.2 ? 1 - age / 1.2 : (age - STAY + 1) / 1.4;
		if (k > 1) return;
		const out = k * k;
		const x = perch.x + (age < 1.2 ? out * w * 0.34 : out * w * 0.36);
		drawMejiro(c, x, perch.y - Math.sin(k * 1.6) * h * 0.07, s, age < 1.2 ? 1 : -1, 0.25, 0.5 + 0.5 * Math.sin(t * 30));
		return;
	}
	// On the branch: short hops along it, turning, and now and then a peck
	const beat = Math.floor((age - 1.2) / 1.7);
	const into = ((age - 1.2) % 1.7) / 1.7;
	const hop = Math.min(1, into / 0.14);
	const spot = (n: number): number => (n < 0 ? 0 : (hash2(n, pass.run, 21) - 0.5) * w * 0.1);
	const along = spot(beat - 1) + (spot(beat) - spot(beat - 1)) * hop;
	const face = spot(beat) <= spot(beat - 1) ? 1 : -1;
	const peck = hash2(beat, 5, 2) < 0.55 ? Math.max(0, Math.sin((into - 0.3) * 22)) * (into > 0.3 && into < 0.72 ? 1 : 0) : 0;
	drawMejiro(c, perch.x + along, perch.y - along * 0.5 - Math.sin(hop * Math.PI) * s * 0.35, s, face, peck, 0);
}

/** 桜: one blossoming bough reaching in from the right, letting petals go, and the white-eye that visits it. */
export const sakura: ScenePainter<SakuraState> = {
	id: "sakura",
	veil: { light: "rgba(247,240,240,0.1)", dark: "rgba(22,16,18,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "桜",
	init: (w, h, rng) => ({
		particles: fillParticles(count(h, 20, 34), w, h, rng, petalP),
		w,
		h,
		bough: createSlot(),
		land: createSlot(),
		perch: { x: 0, y: 0 },
	}),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, petalP, count(h, 20, 34)),
	frame: (s, c) => {
		const { ctx, w, h, dark } = c;
		ctx.drawImage(
			cached(s.land, c, w, h, (g) => paintRiver(g, w, h, dark)),
			0,
			0,
			w,
			h,
		);
		petalRafts(c, dark ? "#f0a5bf" : "#cf6d8f");
		const bough = cached(s.bough, c, w, h, (g) => {
			s.perch = paintBough(g, w, h, dark);
		});
		ctx.save();
		ctx.translate(w, h * 0.5);
		ctx.rotate(lean(c, 0.4, 0.9) * 0.017);
		ctx.globalAlpha = dark ? 0.66 : 0.7;
		ctx.drawImage(bough, -w, -h * 0.5, w, h);
		ctx.translate(-w, -h * 0.5);
		birdOnBough(c, s.perch, dark ? "#f0a5bf" : "#cf6d8f");
		ctx.restore();

		ctx.fillStyle = dark ? "#f0a5bf" : "#cf6d8f";
		for (const p of s.particles) {
			step(p, c.dt, w, h, 18, c);
			ctx.globalAlpha = p.a * p.z;
			// Petals tumble, so each shows its edge as often as its face
			ctx.save();
			ctx.translate(p.x, p.y);
			ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(c.t * 1.5 + p.phase)));
			drawPetal(ctx, 0, 0, p.s, p.r);
			ctx.restore();
		}
		ctx.globalAlpha = 0.9;
		flutter(c, w * 0.76, h * 0.78, w * 0.15, w * 0.036, 1.7, dark ? "#f7d3df" : "#e58fb0", dark ? "#c96f93" : "#93375c");
		ctx.globalAlpha = 1;
	},
};
