import { cached, createSlot, fillRidge, quietLane, type Slot } from "../themes/shared.ts";
import { count, fillParticles, resizeKeep, step, type ParticleState, type Seed } from "../particles.ts";
import { glow, visit } from "../life.ts";
import { mulberry32 } from "../math.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type ChristmasState = ParticleState & { land: Slot; tree: Slot; foot: Slot };

const TIERS = 7;
/** Garland strings wound round the tree: height at the left end, height at the right end (0 top, 1 bottom). */
const GARLANDS = [
	[0.2, 0.28],
	[0.4, 0.31],
	[0.43, 0.55],
	[0.7, 0.57],
	[0.73, 0.87],
] as const;

function flakeP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: (rng() - 0.5) * 4,
		vy: 12 + rng() * 14,
		s: 0.7 + rng() * 1.3,
		r: 0,
		vr: 0,
		a: 0.4 + rng() * 0.45,
		kind: 0,
		phase: rng() * Math.PI * 2,
	};
}

/** Half width of the fir at height `k` (0 top, 1 bottom), as a fraction of its width. */
function firHalf(k: number): number {
	return 0.03 + 0.43 * k ** 0.92;
}

function paintFir(ctx: CanvasRenderingContext2D, tw: number, th: number, dark: boolean): void {
	const rng = mulberry32(1224);
	const cx = tw / 2;
	const greens = dark ? ["#1d3a2f", "#2a5040", "#3a6650"] : ["#2c5443", "#3d6a55", "#55836b"];
	const snow = dark ? "#e4edf5" : "#f7fafc";
	const snowEdge = dark ? "#9fb6cb" : "#8fa5b8";

	const bark = ctx.createLinearGradient(cx - tw * 0.05, 0, cx + tw * 0.05, 0);
	bark.addColorStop(0, dark ? "#6b4d38" : "#7a5a42");
	bark.addColorStop(1, dark ? "#2e2119" : "#4a3426");
	ctx.fillStyle = bark;
	ctx.beginPath();
	ctx.moveTo(cx - tw * 0.04, th * 0.86);
	ctx.quadraticCurveTo(cx - tw * 0.042, th * 0.96, cx - tw * 0.075, th);
	ctx.lineTo(cx + tw * 0.075, th);
	ctx.quadraticCurveTo(cx + tw * 0.042, th * 0.96, cx + tw * 0.04, th * 0.86);
	ctx.fill();

	// Skirts of boughs, lowest first, each overhanging the one below it
	for (let i = TIERS - 1; i >= 0; i--) {
		const top = th * (0.04 + (i / TIERS) * 0.8);
		const bottom = th * (0.04 + ((i + 1.35) / TIERS) * 0.8);
		const half = tw * firHalf((i + 1) / TIERS);
		const edge = (u: number): { x: number; y: number } => ({ x: cx + u * half, y: bottom - Math.abs(u) ** 1.8 * (bottom - top) * 0.2 });
		const points = 9 + i * 2;

		ctx.fillStyle = greens[0] ?? "#1d3a2f";
		ctx.globalAlpha = 1;
		ctx.beginPath();
		ctx.moveTo(cx, top - th * 0.02);
		ctx.quadraticCurveTo(cx - half * 0.34, top + (bottom - top) * 0.55, cx - half, edge(-1).y);
		for (let p = 0; p <= points; p++) {
			const u = -1 + (p / points) * 2;
			const tip = edge(u);
			ctx.lineTo(tip.x, tip.y + th * 0.018 * (0.5 + rng()));
			if (p < points) ctx.lineTo(cx + (u + 1 / points) * half, edge(u).y - th * 0.014);
		}
		ctx.quadraticCurveTo(cx + half * 0.34, top + (bottom - top) * 0.55, cx, top - th * 0.02);
		ctx.fill();

		// Needles fanning down and out, lighter on the left where the moonlight falls
		ctx.lineWidth = 0.8;
		for (let n = 0; n < 46 + i * 22; n++) {
			const u = rng() * 2 - 1;
			const depth = rng() ** 0.7;
			const x = cx + u * half * (0.15 + depth * 0.85);
			const y = top + (edge(u).y - top) * depth;
			const reach = th * (0.012 + rng() * 0.016);
			ctx.strokeStyle = greens[u < 0.1 - rng() * 0.5 ? 2 : 1] ?? "#2a5040";
			ctx.globalAlpha = 0.35 + rng() * 0.5;
			ctx.beginPath();
			ctx.moveTo(x, y);
			ctx.lineTo(x + u * reach * 1.3, y + reach);
			ctx.stroke();
		}

		// Snow lying on the boughs: a lumpy pad that follows the skirt, thicker toward the tips
		for (let n = 0; n < 4 + i; n++) {
			const u = -0.92 + ((n + 0.2 + rng() * 0.6) / (4 + i)) * 1.84;
			const pad = half * (0.13 + rng() * 0.1);
			const at = edge(u);
			const y = at.y - th * (0.016 + rng() * 0.014);
			ctx.save();
			ctx.translate(cx + u * half * 0.93, y);
			ctx.rotate(u * 0.34);
			ctx.globalAlpha = 0.75;
			ctx.fillStyle = snowEdge;
			ctx.beginPath();
			ctx.ellipse(0, th * 0.004, pad, th * 0.0105, 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.globalAlpha = 0.95;
			ctx.fillStyle = snow;
			ctx.beginPath();
			ctx.ellipse(0, 0, pad * 0.94, th * 0.009, 0, 0, Math.PI * 2);
			ctx.ellipse(-pad * 0.25, -th * 0.005, pad * 0.45, th * 0.008, 0, 0, Math.PI * 2);
			ctx.fill();
			ctx.restore();
		}
	}
	ctx.globalAlpha = 1;
}

/** Presents at the foot of the tree, back to front: centre, width and height as fractions of the tree height. */
const GIFTS = [
	{ x: 0.19, y: 0.0, w: 0.1, h: 0.085, box: "#2f6b5a", band: "#f0d9a4" },
	{ x: 0.1, y: 0.012, w: 0.085, h: 0.06, box: "#c8402a", band: "#f6e6c4" },
	{ x: -0.12, y: 0.01, w: 0.095, h: 0.07, box: "#c89440", band: "#b03422" },
] as const;

/** The foot of the tree: presents half sunk in a drift that also buries the trunk. */
function paintFoot(ctx: CanvasRenderingContext2D, fw: number, fh: number, th: number, dark: boolean): void {
	const cx = fw / 2;
	const floor = fh * 0.62;
	const snow = dark ? "#a9bccd" : "#e9eef2";
	for (const gift of GIFTS) {
		const gw = gift.w * th;
		const gh = gift.h * th;
		const x = cx + gift.x * th - gw / 2;
		const y = floor + gift.y * th - gh;
		ctx.fillStyle = gift.box;
		ctx.fillRect(x, y, gw, gh + 2);
		ctx.fillStyle = "rgba(0,0,0,0.2)";
		ctx.fillRect(x + gw * 0.7, y, gw * 0.3, gh + 2);
		ctx.fillStyle = gift.band;
		ctx.fillRect(x + gw * 0.42, y, gw * 0.16, gh + 2);
		ctx.strokeStyle = gift.band;
		ctx.lineWidth = Math.max(1, gw * 0.07);
		ctx.beginPath();
		ctx.ellipse(x + gw * 0.36, y - gw * 0.08, gw * 0.14, gw * 0.07, 0.45, 0, Math.PI * 2);
		ctx.ellipse(x + gw * 0.64, y - gw * 0.08, gw * 0.14, gw * 0.07, -0.45, Math.PI, Math.PI * 3);
		ctx.stroke();
		ctx.fillStyle = snow;
		ctx.beginPath();
		ctx.ellipse(x + gw / 2, floor + gift.y * th + 1, gw * 0.68, gw * 0.11, 0, 0, Math.PI * 2);
		ctx.fill();
	}
	// Drift: solid at its crest, gone before the edges of the strip
	ctx.save();
	ctx.translate(cx, floor + fh * 0.12);
	ctx.scale(1, 0.14);
	const r = fw * 0.5;
	const drift = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
	drift.addColorStop(0, snow);
	drift.addColorStop(0.45, dark ? "rgba(169,188,205,0.75)" : "rgba(233,238,242,0.8)");
	drift.addColorStop(1, dark ? "rgba(169,188,205,0)" : "rgba(233,238,242,0)");
	ctx.fillStyle = drift;
	ctx.fillRect(-r, -r, r * 2, r * 2);
	ctx.restore();
}

function paintStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
	ctx.beginPath();
	for (let i = 0; i < 10; i++) {
		const a = -Math.PI / 2 + (i * Math.PI) / 5;
		const d = i % 2 === 0 ? r : r * 0.45;
		ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
	}
	ctx.closePath();
	ctx.fill();
}

/** The toy train, engine first: how far each piece trails behind (radians round the loop), its length and its colours. */
const TRAIN = [
	{ back: 0, long: 1.1, body: "#c8402a", trim: "#f0d08a" },
	{ back: 0.5, long: 0.95, body: "#2f6b5a", trim: "#f0d9a4" },
	{ back: 0.96, long: 0.95, body: "#c89440", trim: "#8e2a1a" },
	{ back: 1.42, long: 0.95, body: "#8c3f5a", trim: "#f0d9a4" },
] as const;
/** Radians a second: a lap in about fourteen seconds. */
const TRAIN_SPEED = 0.45;

type Loop = { x: number; y: number; rx: number; ry: number; unit: number };

/** One half of the loop, so the tree can stand between the two. */
function drawTrain(c: SceneContext, loop: Loop, front: boolean): void {
	const { ctx, t, dark } = c;
	const { x, y, rx, ry, unit } = loop;
	const from = front ? 0 : Math.PI;
	ctx.save();
	ctx.strokeStyle = dark ? "#c9b48c" : "#7d6242";
	ctx.lineWidth = 0.8;
	for (const gauge of [0.94, 1.06]) {
		ctx.globalAlpha = front ? 0.55 : 0.3;
		ctx.beginPath();
		ctx.ellipse(x, y, rx * gauge, ry * gauge, 0, from, from + Math.PI);
		ctx.stroke();
	}
	const pieces = TRAIN.map((piece) => ({ ...piece, a: t * TRAIN_SPEED - piece.back })).filter((piece) => Math.sin(piece.a) >= 0 === front);
	// Smoke hangs where the engine was when it puffed
	for (let i = 0; i < 7 && !c.reduced; i++) {
		const age = ((t * 1.5 + i) % 7) / 1.5;
		const a = (t - age) * TRAIN_SPEED;
		if (Math.sin(a) >= 0 !== front) continue;
		const k = age / (7 / 1.5);
		glow(
			ctx,
			dark ? "214,222,232" : "120,132,146",
			x + Math.cos(a) * rx + c.gust * k * 10,
			y + Math.sin(a) * ry - unit * (1.2 + k * 2.2),
			unit * (0.35 + k * 0.9),
			(1 - k) * 0.55,
		);
	}
	pieces.sort((p, q) => Math.sin(p.a) - Math.sin(q.a));
	for (const piece of pieces) {
		const px = x + Math.cos(piece.a) * rx;
		const py = y + Math.sin(piece.a) * ry;
		const depth = 0.82 + 0.18 * Math.sin(piece.a);
		// Round the ends we see the train nearly head on, so it shortens
		const long = unit * piece.long * (0.42 + 0.58 * Math.abs(Math.sin(piece.a))) * depth;
		const tall = unit * 0.62 * depth;
		const ahead = Math.sin(piece.a) >= 0 ? -1 : 1;
		ctx.globalAlpha = front ? 1 : 0.8;
		ctx.fillStyle = "rgba(0,0,0,0.28)";
		ctx.fillRect(px - long / 2, py - 1, long, 1.6);
		ctx.fillStyle = piece.body;
		ctx.beginPath();
		ctx.roundRect(px - long / 2, py - tall, long, tall * 0.86, 1.4);
		ctx.fill();
		ctx.fillStyle = piece.trim;
		ctx.fillRect(px - long / 2, py - tall * 0.44, long, Math.max(0.8, tall * 0.13));
		if (piece.back === 0) {
			// Cab behind, chimney and lamp ahead
			ctx.fillStyle = piece.body;
			ctx.fillRect(px - ahead * long * 0.5 - (ahead < 0 ? long * 0.34 : 0), py - tall * 1.5, long * 0.34, tall * 0.7);
			ctx.fillStyle = "#3a2b26";
			ctx.fillRect(px + ahead * long * 0.28 - unit * 0.07, py - tall * 1.45, unit * 0.15, tall * 0.5);
			glow(ctx, "255,214,140", px + ahead * long * 0.56, py - tall * 0.5, unit * 0.9, 0.75);
		} else {
			ctx.fillStyle = "#ffdf9e";
			for (const at of [-0.26, 0.1]) ctx.fillRect(px + long * at, py - tall * 0.76, long * 0.17, tall * 0.24);
		}
		ctx.fillStyle = dark ? "#1c1512" : "#3a2b26";
		ctx.beginPath();
		for (const at of [-0.28, 0.28]) {
			ctx.moveTo(px + long * at + tall * 0.15, py - 0.6);
			ctx.arc(px + long * at, py - 0.6, tall * 0.15, 0, Math.PI * 2);
		}
		ctx.fill();
	}
	ctx.restore();
}

/** One reindeer facing left, `s` long, at a gallop. */
function drawReindeer(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, stride: number): void {
	ctx.beginPath();
	ctx.ellipse(x, y, s * 0.36, s * 0.15, 0.06, 0, Math.PI * 2);
	ctx.moveTo(x - s * 0.24, y - s * 0.06);
	ctx.lineTo(x - s * 0.44, y - s * 0.42);
	ctx.lineTo(x - s * 0.34, y - s * 0.46);
	ctx.lineTo(x - s * 0.1, y - s * 0.1);
	ctx.moveTo(x - s * 0.36, y - s * 0.42);
	ctx.ellipse(x - s * 0.48, y - s * 0.43, s * 0.14, s * 0.075, 0.35, 0, Math.PI * 2);
	ctx.fill();
	ctx.beginPath();
	for (const [hip, swing] of [
		[-0.24, stride],
		[-0.16, -stride],
		[0.22, -stride],
		[0.3, stride],
	] as const) {
		ctx.moveTo(x + s * hip, y + s * 0.08);
		ctx.lineTo(x + s * (hip + swing * 0.16), y + s * 0.26);
		ctx.lineTo(x + s * (hip + swing * 0.3), y + s * 0.4);
	}
	for (const lean of [0, 0.12]) {
		ctx.moveTo(x - s * 0.4, y - s * 0.48);
		ctx.quadraticCurveTo(x - s * (0.3 - lean), y - s * 0.62, x - s * (0.36 - lean), y - s * 0.82);
		ctx.moveTo(x - s * (0.33 - lean), y - s * 0.66);
		ctx.lineTo(x - s * (0.22 - lean), y - s * 0.78);
	}
	ctx.stroke();
}

/** The sleigh, crossing behind the tree from the right with gold dust coming off it. */
function drawSleigh(c: SceneContext, unit: number, top: number): void {
	const pass = visit(c, 24, 8.5, 4);
	if (!pass) return;
	const { ctx, w, t, dark } = c;
	const s = unit * 0.062;
	const path = (k: number): { x: number; y: number } => ({ x: w * (1.2 - k * 1.75), y: top + unit * (0.5 - 0.62 * Math.sin(k * 2.1)) });
	for (let i = 0; i < 26; i++) {
		const behind = i / 26;
		const at = path(pass.k - behind * 0.13 - 0.03);
		const spark = 0.5 + 0.5 * Math.sin(t * 7 + i * 2.3);
		glow(
			ctx,
			dark ? "255,214,140" : "214,140,40",
			at.x + s * 2.4,
			at.y + s * (0.6 + behind * 2 + Math.sin(i * 4.7) * 0.7),
			1.4 + spark * 2,
			(1 - behind) * (0.35 + spark * 0.6),
		);
	}
	ctx.save();
	ctx.fillStyle = dark ? "#e3c08a" : "#5a3a26";
	ctx.strokeStyle = ctx.fillStyle;
	ctx.lineWidth = Math.max(0.8, s * 0.075);
	ctx.lineCap = "round";
	ctx.globalAlpha = 0.95;
	for (let i = 0; i < 3; i++) {
		const at = path(pass.k + 0.052 * (2.6 - i) * 0.62);
		drawReindeer(ctx, at.x, at.y + Math.sin(t * 7 + i) * s * 0.06, s, Math.sin(t * 9 + i * 1.1));
	}
	const at = path(pass.k - 0.012);
	const lead = path(pass.k + 0.084);
	ctx.lineWidth = 0.6;
	ctx.beginPath();
	ctx.moveTo(at.x - s * 0.4, at.y);
	ctx.lineTo(lead.x, lead.y);
	ctx.stroke();
	ctx.translate(at.x, at.y);
	ctx.rotate(0.08 - pass.k * 0.12);
	ctx.fillStyle = dark ? "#d8503a" : "#b8361e";
	ctx.beginPath();
	ctx.moveTo(-s * 0.55, -s * 0.12);
	ctx.quadraticCurveTo(-s * 0.3, s * 0.02, 0, -s * 0.04);
	ctx.lineTo(s * 0.16, -s * 0.34);
	ctx.quadraticCurveTo(s * 0.62, -s * 0.5, s * 0.6, -s * 0.2);
	ctx.quadraticCurveTo(s * 0.55, s * 0.28, 0.05 * s, s * 0.24);
	ctx.quadraticCurveTo(-s * 0.5, s * 0.22, -s * 0.55, -s * 0.12);
	ctx.fill();
	ctx.fillStyle = dark ? "#e3c08a" : "#7a4a2a";
	ctx.beginPath();
	ctx.ellipse(s * 0.36, -s * 0.44, s * 0.24, s * 0.26, 0, 0, Math.PI * 2);
	ctx.ellipse(-s * 0.06, -s * 0.2, s * 0.15, s * 0.2, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(-s * 0.72, s * 0.28);
	ctx.quadraticCurveTo(-s * 0.6, s * 0.4, s * 0.5, s * 0.36);
	ctx.stroke();
	ctx.restore();
}

/** A white hare crossing the near snow in bounds, stopping once to listen. */
function drawHare(c: SceneContext, y: number, unit: number): void {
	const pass = visit(c, 19, 9, 11);
	if (!pass) return;
	const { ctx, w, t, dark } = c;
	const s = unit * 0.098;
	// Runs, waits between 45% and 62%, runs on
	const run = pass.k < 0.45 ? pass.k : Math.max(0.45, pass.k - 0.17);
	const still = pass.k >= 0.45 && pass.k < 0.62;
	const bound = still ? 0 : Math.abs(Math.sin(run * 31));
	const x = w * (1.08 - run * 0.95);
	ctx.save();
	ctx.translate(x, y - bound * s * 0.65);
	ctx.rotate(still ? 0 : Math.cos(run * 31) * 0.2);
	ctx.fillStyle = dark ? "#f1f5f9" : "#ffffff";
	ctx.strokeStyle = dark ? "#8aa0b5" : "#7f96ab";
	ctx.lineWidth = 0.7;
	const shape = (trace: () => void): void => {
		ctx.beginPath();
		trace();
		ctx.stroke();
		ctx.fill();
	};
	// Ears up and turning while it listens, laid back when it runs
	for (const ear of still ? [0.02 + Math.sin(t * 3) * 0.1, 0.36] : [0.85, 1.08]) {
		ctx.save();
		ctx.translate(-s * 0.2, -s * 0.58);
		ctx.rotate(ear);
		shape(() => ctx.ellipse(0, -s * 0.22, s * 0.06, s * 0.23, 0, 0, Math.PI * 2));
		ctx.restore();
	}
	shape(() => ctx.ellipse(s * 0.5, -s * 0.28, s * 0.09, s * 0.08, 0, 0, Math.PI * 2));
	// Hind foot and forepaws, stretched out in the bound
	const reach = still ? 0 : 0.16 + 0.14 * Math.cos(run * 62);
	shape(() => ctx.ellipse(s * (0.26 + reach), -s * 0.05, s * 0.19, s * 0.06, 0.1, 0, Math.PI * 2));
	shape(() => ctx.ellipse(-s * (0.18 + reach), -s * 0.07, s * 0.1, s * 0.055, -0.3, 0, Math.PI * 2));
	shape(() => ctx.ellipse(s * 0.12, -s * 0.28, s * (still ? 0.34 : 0.42), s * (still ? 0.26 : 0.21), 0.12, 0, Math.PI * 2));
	shape(() => ctx.ellipse(-s * 0.27, -s * 0.48, s * 0.18, s * 0.145, -0.15, 0, Math.PI * 2));
	ctx.fillStyle = "#2a2f38";
	ctx.beginPath();
	ctx.arc(-s * 0.33, -s * 0.5, s * 0.032, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

/** クリスマス: one lit fir in deep snow, its lights running up the garlands, a toy train round its foot and now and then a sleigh overhead. */
export const christmas: ScenePainter<ChristmasState> = {
	id: "christmas",
	veil: { light: "rgba(238,240,242,0.1)", dark: "rgba(12,16,22,0.1)" },
	fieldGlyphs: "、。・※",
	kanji: "聖",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 34, 70), w, h, rng, flakeP), w, h, land: createSlot(), tree: createSlot(), foot: createSlot() }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, flakeP, count(h, 34, 70)),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const th = Math.min(w * 1.02, h * 0.34);
		const tw = th * 0.68;
		const cx = w * 0.78;
		const ground = h * 0.815;
		const top = ground - th;

		const bank = (x: number): number => ground - h * 0.004 - Math.sin(x / 62 + 0.5) * h * 0.008 - ((x - w * 0.5) / w) * h * 0.012;
		const land = cached(s.land, c, w, h, (g) => {
			const rng = mulberry32(25);
			const far = (x: number): number => ground - h * 0.04 - Math.sin(x / 39 + 2) * h * 0.011;
			const bankTone = dark ? "#8fa6be" : "#7f96ab";
			fillRidge(g, w, h, bankTone, dark ? 0.16 : 0.2, far);
			// A far tree line standing on the ridge
			g.fillStyle = dark ? "#53708a" : "#6f8c86";
			g.globalAlpha = dark ? 0.4 : 0.38;
			for (let x = -4; x < w + 8; x += 6 + rng() * 10) {
				const s0 = h * (0.012 + rng() * 0.018);
				g.beginPath();
				g.moveTo(x, far(x) + 2 - s0 * 1.5);
				g.lineTo(x + s0 * 0.42, far(x) + 3);
				g.lineTo(x - s0 * 0.42, far(x) + 3);
				g.fill();
			}
			fillRidge(g, w, h, dark ? "#c3d3e2" : "#8ba0b4", dark ? 0.26 : 0.3, bank);
			g.globalCompositeOperation = "destination-out";
			const fade = g.createLinearGradient(0, ground, 0, h * 0.95);
			fade.addColorStop(0, "rgba(0,0,0,0)");
			fade.addColorStop(1, "rgba(0,0,0,1)");
			g.globalAlpha = 1;
			g.fillStyle = fade;
			g.fillRect(0, ground, w, h - ground);
		});
		ctx.drawImage(land, 0, 0, w, h);

		// The tree's light on the air and on the snow around it
		const breath = c.reduced ? 1 : 0.92 + 0.08 * Math.sin(t * 0.7);
		for (const [y, r, squash, a] of [
			[ground - th * 0.42, th * 0.62, 1, dark ? 0.2 : 0.2],
			[ground + h * 0.004, th * 0.6, 0.17, dark ? 0.42 : 0.4],
		] as const) {
			ctx.save();
			ctx.translate(cx, y);
			ctx.scale(1, squash);
			const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
			glow.addColorStop(0, dark ? "rgba(255,190,104,1)" : "rgba(240,168,80,1)");
			glow.addColorStop(1, "rgba(255,180,90,0)");
			ctx.globalAlpha = a * breath;
			ctx.fillStyle = glow;
			ctx.fillRect(-r, -r, r * 2, r * 2);
			ctx.restore();
		}

		drawSleigh(c, th, top);
		const loop: Loop = { x: cx, y: ground + th * 0.028, rx: th * 0.335, ry: th * 0.05, unit: th * 0.085 };
		drawTrain(c, loop, false);

		const tree = cached(s.tree, c, tw, th, (g) => paintFir(g, tw, th, dark));
		ctx.globalAlpha = dark ? 0.88 : 0.8;
		ctx.drawImage(tree, cx - tw / 2, top, tw, th);

		const fw = th * 0.8;
		const fh = th * 0.24;
		const foot = cached(s.foot, c, fw, fh, (g) => paintFoot(g, fw, fh, th, dark));
		ctx.drawImage(foot, cx - fw / 2, ground - fh * 0.62, fw, fh);
		drawTrain(c, loop, true);

		// Garlands: each bulb breathes on its own clock, and every few seconds a bright band climbs the tree
		const climb = c.reduced ? -1 : 1.15 - ((t * 0.3) % 1.9);
		const colors = dark ? ["#ffd28a", "#ff7a5c", "#ffe9bf"] : ["#f2b04a", "#d8452c", "#ffe0a0"];
		for (const [row, [left, right]] of GARLANDS.entries()) {
			const bulbs = 4 + row * 2;
			for (let i = 0; i < bulbs; i++) {
				const u = (i + 0.5) / bulbs;
				const k = left + (right - left) * u + Math.sin(u * Math.PI) * 0.045;
				const x = cx + (u * 2 - 1) * tw * firHalf(k) * 0.82;
				const y = top + th * (0.05 + k * 0.84);
				const band = Math.max(0, 1 - Math.abs(k - climb) / 0.13);
				const on = c.reduced ? 0.85 : Math.min(1, 0.45 + 0.4 * Math.sin(t * 1.7 + row * 1.9 + i * 2.4) + band * 0.7);
				ctx.fillStyle = colors[(i + row) % 3] ?? "#ffd28a";
				ctx.globalAlpha = 0.24 * on + band * 0.14;
				ctx.beginPath();
				ctx.arc(x, y, tw * (0.034 + band * 0.008), 0, Math.PI * 2);
				ctx.fill();
				ctx.globalAlpha = 0.35 + 0.65 * on;
				ctx.beginPath();
				ctx.arc(x, y, tw * (0.0125 + band * 0.005), 0, Math.PI * 2);
				ctx.fill();
			}
		}

		const halo = ctx.createRadialGradient(cx, top + th * 0.015, 0, cx, top + th * 0.015, th * 0.13);
		halo.addColorStop(0, dark ? "rgba(255,220,150,0.6)" : "rgba(236,170,70,0.5)");
		halo.addColorStop(1, "rgba(255,210,130,0)");
		ctx.globalAlpha = breath;
		ctx.fillStyle = halo;
		ctx.fillRect(cx - th * 0.13, top - th * 0.115, th * 0.26, th * 0.26);
		ctx.globalAlpha = 1;
		ctx.fillStyle = dark ? "#ffe2a3" : "#dd9a2c";
		// The star throws rays that turn slowly and breathe
		const sy = top + th * 0.015;
		ctx.save();
		ctx.translate(cx, sy);
		ctx.rotate(c.reduced ? 0 : t * 0.12);
		for (let i = 0; i < 8; i++) {
			const reach = th * (i % 2 === 0 ? 0.13 : 0.08) * (0.8 + (c.reduced ? 0 : 0.25 * Math.sin(t * 1.6 + i * 0.8)));
			ctx.rotate(Math.PI / 4);
			ctx.globalAlpha = 0.34;
			ctx.beginPath();
			ctx.moveTo(-th * 0.006, 0);
			ctx.lineTo(0, -reach);
			ctx.lineTo(th * 0.006, 0);
			ctx.fill();
		}
		ctx.restore();
		ctx.globalAlpha = 1;
		paintStar(ctx, cx, sy, th * 0.036);
		drawHare(c, ground + h * 0.032, th);
		quietLane(c, dark ? 0.66 : 0.78);

		ctx.fillStyle = dark ? "#e6eef6" : "#8299ae";
		for (const p of s.particles) {
			step(p, c.dt, w, h, 10, c);
			ctx.globalAlpha = p.a * p.z;
			ctx.beginPath();
			ctx.arc(p.x, p.y, p.s * (0.5 + p.z * 0.6), 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	},
};
