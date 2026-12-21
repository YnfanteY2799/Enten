import { count, fillParticles, resizeKeep, step, type ParticleState, type Seed } from "../particles.ts";
import { cached, createSlot, dissolve, fillRidge, wobble, type Slot } from "./shared.ts";
import { glow } from "../life.ts";
import { clamp, mulberry32 } from "../math.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type Leaf = { a: number; d: number; s: number; r: number; strip: boolean; phase: number };
type KinzumiState = ParticleState & { ring: Slot; land: Slot; leaves: Array<Leaf> };

/** The burner's place on the desk, as fractions of the layer. */
const BURNER = { x: 0.6, y: 0.875 } as const;

/** Behind the ring, gold-leaf mountains as on a screen; in front, the edge of the desk with an inkstone and the burner. */
function paintStudio(g: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
	const gold = dark ? "#8a6a2a" : "#d8b866";
	for (const [seed, base, amp, alpha] of [
		[4, 0.62, 0.06, dark ? 0.16 : 0.18],
		[11, 0.69, 0.04, dark ? 0.24 : 0.24],
	] as const) {
		const line = wobble(seed, h * 0.012);
		fillRidge(g, w, h, gold, alpha, (x) => h * base + line(x) - Math.abs(Math.sin(x / (w * 0.22) + seed)) * h * amp);
	}
	// Gold cloud bands lying across the peaks, the way the screens break them up
	g.fillStyle = dark ? "#b08a40" : "#e8cc88";
	g.globalAlpha = dark ? 0.25 : 0.35;
	for (const [x, y, rx] of [
		[0.7, 0.665, 0.2],
		[0.92, 0.7, 0.16],
	] as const) {
		g.beginPath();
		g.ellipse(w * x, h * y, w * rx, h * 0.008, 0, 0, Math.PI * 2);
		g.ellipse(w * (x - rx * 0.4), h * (y - 0.008), w * rx * 0.5, h * 0.007, 0, 0, Math.PI * 2);
		g.fill();
	}
	g.globalAlpha = 1;
	// Mist takes the mountains at the waist, so they float rather than stand on the desk
	dissolve(g, w, h, { top: [0.5, 0.6], bottom: [0.8, 0.71] });
	const top = h * 0.87;
	g.fillStyle = dark ? "#16120c" : "#5a4632";
	g.globalAlpha = dark ? 0.95 : 0.5;
	g.fillRect(0, top, w, h - top);
	g.fillStyle = dark ? "#2e2416" : "#8a6a48";
	g.fillRect(0, top, w, 2);
	// Inkstone, with its well of ink
	g.globalAlpha = dark ? 0.95 : 0.8;
	g.fillStyle = dark ? "#0a0a0a" : "#2a2622";
	g.beginPath();
	g.roundRect(w * 0.8, top - h * 0.014, w * 0.16, h * 0.014, 2);
	g.fill();
	g.fillStyle = dark ? "#2a2a2a" : "#4a4440";
	g.beginPath();
	g.ellipse(w * 0.86, top - h * 0.013, w * 0.04, h * 0.003, 0, 0, Math.PI * 2);
	g.fill();
	// The burner: a small round bowl on three feet
	const bx = w * BURNER.x;
	const by = h * BURNER.y;
	g.fillStyle = dark ? "#6a5430" : "#8a6a30";
	g.beginPath();
	g.ellipse(bx, by - h * 0.012, w * 0.035, h * 0.011, 0, 0, Math.PI);
	g.fill();
	g.fillRect(bx - w * 0.03, by - h * 0.004, 1.5, h * 0.004);
	g.fillRect(bx + w * 0.028, by - h * 0.004, 1.5, h * 0.004);
	g.globalAlpha = 1;
	dissolve(g, w, h, { left: [0.32, 0.58], bottom: [1, 0.93] });
}

/** One thread of incense smoke: straight off the stick, then breaking into slow curls, bent by the gusts. */
function incense(c: SceneContext): void {
	const { ctx, w, h, t, dark } = c;
	const x = w * BURNER.x;
	const y = h * BURNER.y - h * 0.026;
	ctx.strokeStyle = dark ? "#cfc9ba" : "#6a6258";
	ctx.lineWidth = 1;
	ctx.beginPath();
	for (let i = 0; i <= 40; i++) {
		const v = i / 40;
		const curl = v > 0.25 ? (v - 0.25) ** 1.3 : 0;
		ctx.lineTo(x + Math.sin(v * 9 - t * 1.1) * curl * w * 0.08 + c.gust * curl * w * 0.25, y - v * h * 0.24);
	}
	const fade = ctx.createLinearGradient(0, y, 0, y - h * 0.24);
	fade.addColorStop(0, dark ? "rgba(207,201,186,0.6)" : "rgba(106,98,88,0.55)");
	fade.addColorStop(1, "rgba(120,110,100,0)");
	ctx.strokeStyle = fade;
	ctx.stroke();
	ctx.strokeStyle = dark ? "#8a7a60" : "#6a5440";
	ctx.beginPath();
	ctx.moveTo(x, y + h * 0.014);
	ctx.lineTo(x, y);
	ctx.stroke();
	glow(ctx, dark ? "255,140,60" : "220,90,30", x, y, 2.4, 0.7 + 0.3 * Math.sin(t * 2.2));
}

/** The stroke starts low on the left and stops just short of closing. */
const START = Math.PI * 0.72;
const SWEEP = Math.PI * 1.86;
const DRAW_S = 2.4;
/** The ring is pulled afresh this often; the old one dries and lets its leaf go over the last `FADE_S`. */
const CYCLE_S = 26;
const FADE_S = 3;

function flakeP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.5) * 5,
		vy: 5 + rng() * 8,
		s: 1.6 + rng() * 2.4,
		r: rng() * Math.PI * 2,
		vr: (rng() - 0.5) * 0.7,
		a: 0.4 + rng() * 0.4,
		kind: 0,
		phase: rng() * Math.PI * 2,
	};
}

/** Gold leaf falls where the brush was wettest, around the start of the stroke. */
function scatterLeaves(): Array<Leaf> {
	const rng = mulberry32(88);
	return Array.from({ length: 46 }, () => {
		const spread = (rng() + rng() + rng()) / 3 - 0.5;
		return {
			a: START - 0.75 + spread * 3.1,
			d: 1 + (rng() - 0.5) * 0.36,
			s: 1.5 + rng() ** 2 * 6.5,
			r: rng() * Math.PI,
			strip: rng() < 0.3,
			phase: rng() * Math.PI * 2,
		};
	});
}

function paintRing(ctx: CanvasRenderingContext2D, size: number, ink: string): void {
	const rng = mulberry32(19);
	const r = size * 0.4;
	const brush = size * 0.085;
	ctx.translate(size / 2, size / 2);
	ctx.strokeStyle = ink;
	// One arc per bristle. Each runs dry at its own point and skips as it does.
	for (let i = 0; i < 64; i++) {
		const across = i / 63 - 0.5;
		const wander = rng() * 6;
		const dry = 0.42 + rng() * 0.62 - Math.abs(across) * 0.3;
		ctx.lineWidth = 0.7 + rng() * 1.5;
		let a = START - 0.06 * rng();
		while (a < START + SWEEP) {
			const k = (a - START) / SWEEP;
			const seg = 0.07 + rng() * 0.12;
			const press = 1 - 0.42 * Math.sin(clamp(k, 0, 1) * Math.PI) ** 2 - k * 0.2;
			const skip = k > dry && rng() < 0.35 + (k - dry) * 1.1;
			if (!skip) {
				ctx.globalAlpha = (k > dry ? 0.35 : 0.8) * (0.55 + rng() * 0.45);
				ctx.beginPath();
				ctx.arc(0, 0, Math.max(0, r + across * brush * 2 * press + Math.sin(a * 2 + wander) * 0.5), a, Math.min(a + seg + 0.015, START + SWEEP));
				ctx.stroke();
			}
			a += seg;
		}
	}
}

/** The brush that pulls the stroke: tip on the paper, handle leaning away, lifting off at the end. */
function drawBrush(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, lift: number, dark: boolean): void {
	ctx.save();
	ctx.translate(x + lift * size * 0.12, y - lift * size * 0.3);
	ctx.rotate(0.5 - lift * 0.15);
	ctx.globalAlpha = (1 - lift) * 0.95;
	ctx.fillStyle = dark ? "#e8e2d2" : "#1d1d1d";
	ctx.beginPath();
	ctx.moveTo(0, size * 0.012);
	ctx.bezierCurveTo(-size * 0.075, -size * 0.08, -size * 0.045, -size * 0.17, -size * 0.026, -size * 0.19);
	ctx.lineTo(size * 0.026, -size * 0.19);
	ctx.bezierCurveTo(size * 0.045, -size * 0.17, size * 0.075, -size * 0.08, 0, size * 0.012);
	ctx.fill();
	ctx.fillStyle = dark ? "#d6b062" : "#b08a34";
	ctx.fillRect(-size * 0.03, -size * 0.225, size * 0.06, size * 0.042);
	ctx.fillStyle = dark ? "#a08560" : "#8a6a42";
	ctx.fillRect(-size * 0.021, -size * 0.62, size * 0.042, size * 0.4);
	ctx.fillStyle = "rgba(255,255,255,0.2)";
	ctx.fillRect(-size * 0.012, -size * 0.62, size * 0.01, size * 0.4);
	ctx.restore();
}

/** 金墨: an ensō pulled in one stroke, gold leaf settling on the wet ink; then the paper dries and the brush comes back. */
export const kinzumi: ScenePainter<KinzumiState> = {
	id: "kinzumi",
	veil: { light: "rgba(238,237,232,0.1)", dark: "rgba(16,16,16,0.1)" },
	fieldGlyphs: "、。・○",
	kanji: "金",
	init: (w, h, rng) => ({
		particles: fillParticles(count(h, 14, 24), w, h, rng, flakeP),
		w,
		h,
		ring: createSlot(),
		land: createSlot(),
		leaves: scatterLeaves(),
	}),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, flakeP, count(h, 14, 24)),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const size = Math.min(w * 0.54, h * 0.26);
		const cx = w * 0.77;
		const cy = h * 0.7;
		const gold = dark ? ["#d6b062", "#f0d492", "#a98440"] : ["#b08a34", "#cfa850", "#8a6a20"];
		const clock = t % CYCLE_S;
		const done = c.reduced ? 1 : clamp(clock / DRAW_S, 0, 1);
		const drawn = done * done * (3 - 2 * done);
		const gone = c.reduced ? 0 : clamp((clock - CYCLE_S + FADE_S) / FADE_S, 0, 1);

		ctx.drawImage(
			cached(s.land, c, w, h, (g) => paintStudio(g, w, h, dark)),
			0,
			0,
			w,
			h,
		);
		incense(c);
		const ring = cached(s.ring, c, size, size, (g) => paintRing(g, size, dark ? "#cfc9ba" : "#1d1d1d"));
		ctx.save();
		ctx.translate(cx, cy);
		if (drawn < 1) {
			ctx.beginPath();
			ctx.moveTo(0, 0);
			ctx.arc(0, 0, size, START - 0.1, START + SWEEP * drawn);
			ctx.closePath();
			ctx.clip();
		}
		ctx.globalAlpha = (dark ? 0.46 : 0.5) * (1 - gone);
		ctx.drawImage(ring, -size / 2, -size / 2, size, size);
		ctx.restore();

		// A glint that runs round the stroke, as if the light in the room had moved
		if (!c.reduced && done === 1) {
			const lead = START + ((clock * 0.085) % 1) * SWEEP;
			ctx.lineCap = "round";
			for (let i = 0; i < 12; i++) {
				const a = lead - i * 0.05;
				if (a < START) break;
				ctx.globalAlpha = (1 - i / 12) * 0.3 * (1 - gone);
				ctx.strokeStyle = gold[1] ?? "#f0d492";
				ctx.lineWidth = size * 0.05 * (1 - i / 14);
				ctx.beginPath();
				ctx.arc(cx, cy, size * 0.4, a - 0.05, a);
				ctx.stroke();
			}
			ctx.lineCap = "butt";
			glow(ctx, dark ? "255,226,150" : "222,176,80", cx + Math.cos(lead) * size * 0.4, cy + Math.sin(lead) * size * 0.4, size * 0.13, 0.75 * (1 - gone));
		}

		const settle = c.reduced ? 1 : clamp((clock - DRAW_S * 0.6) / 1.4, 0, 1);
		for (const leaf of s.leaves) {
			const glint = 0.5 + 0.5 * Math.sin(t * 1.3 + leaf.phase);
			// Drifts down on to the ink, and lifts off again when it dries
			const loft = (1 - settle) ** 2 * size * 0.22 + gone ** 2 * size * 0.3;
			ctx.save();
			ctx.translate(
				cx + Math.cos(leaf.a) * size * 0.4 * leaf.d + Math.sin(leaf.phase + loft * 0.1) * loft * 0.4,
				cy + Math.sin(leaf.a) * size * 0.4 * leaf.d - loft,
			);
			ctx.rotate(leaf.r + loft * 0.06);
			ctx.globalAlpha = settle * (1 - gone) * (0.6 + 0.4 * glint);
			ctx.fillStyle = gold[glint > 0.82 ? 1 : leaf.phase > 4 ? 2 : 0] ?? "#b08a34";
			if (leaf.strip) ctx.fillRect(-leaf.s, -0.45, leaf.s * 2, 0.9);
			else ctx.fillRect(-leaf.s / 2, -leaf.s / 2, leaf.s, leaf.s * 0.92);
			ctx.restore();
		}

		// The brush is there only while it is needed
		const lift = c.reduced ? 1 : clamp((clock - DRAW_S) / 0.7, 0, 1);
		if (lift < 1) {
			const head = START + SWEEP * drawn;
			drawBrush(ctx, cx + Math.cos(head) * size * 0.4, cy + Math.sin(head) * size * 0.4, size, lift, dark);
		}

		for (const p of s.particles) {
			step(p, c.dt, w, h, 10, c);
			const turn = Math.cos(t * 1.8 + p.phase);
			ctx.save();
			ctx.translate(p.x, p.y);
			ctx.rotate(p.r);
			ctx.scale(Math.max(0.15, Math.abs(turn)), 1);
			ctx.globalAlpha = p.a * p.z;
			ctx.fillStyle = gold[turn > 0.9 ? 1 : 0] ?? "#b08a34";
			ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
			ctx.restore();
		}
		ctx.globalAlpha = 1;
	},
};
