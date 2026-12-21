import { drawNote } from "../sprites.ts";
import { hash2, INK_FONT, mulberry32 } from "../math.ts";
import { cached, type Point, type Slot } from "./shared.ts";
import { mod } from "../life.ts";

import type { SceneContext } from "../types.ts";

/** Instruments and records for the Jazz and Tokyo Jazz scenes. */

const TAU = Math.PI * 2;

export type RecordInk = { disc: string; groove: string; label: string; mark: string; shine: string };

function paintDisc(g: CanvasRenderingContext2D, r: number, ink: RecordInk, glyph: string): void {
	const rng = mulberry32(331);
	g.translate(r, r);
	g.fillStyle = ink.disc;
	g.beginPath();
	g.arc(0, 0, r * 0.99, 0, TAU);
	g.fill();
	g.strokeStyle = ink.groove;
	g.lineWidth = 0.6;
	for (let i = 0; i < 26; i++) {
		const at = 0.4 + (i / 26) * 0.56;
		// Wider dark bands between tracks
		if (i % 7 === 5) continue;
		g.globalAlpha = 0.16 + rng() * 0.3;
		g.beginPath();
		g.arc(0, 0, r * at, 0, TAU);
		g.stroke();
	}
	// Dust and hairlines, which are what give the turning away
	for (let i = 0; i < 22; i++) {
		const a = rng() * TAU;
		g.globalAlpha = 0.25 + rng() * 0.45;
		g.beginPath();
		g.arc(0, 0, r * (0.42 + rng() * 0.52), a, a + 0.06 + rng() * 0.3);
		g.stroke();
	}
	g.globalAlpha = 1;
	g.fillStyle = ink.label;
	g.beginPath();
	g.arc(0, 0, r * 0.34, 0, TAU);
	g.fill();
	g.strokeStyle = ink.mark;
	g.globalAlpha = 0.5;
	g.beginPath();
	g.arc(0, 0, r * 0.3, 0, TAU);
	g.stroke();
	g.globalAlpha = 0.9;
	g.fillStyle = ink.mark;
	g.textAlign = "center";
	g.textBaseline = "middle";
	g.font = `700 ${String(Math.round(r * 0.2))}px ${INK_FONT}`;
	g.fillText(glyph, 0, -r * 0.16);
	g.fillRect(-r * 0.14, r * 0.12, r * 0.28, 1);
	g.fillRect(-r * 0.09, r * 0.19, r * 0.18, 1);
	g.globalCompositeOperation = "destination-out";
	g.globalAlpha = 1;
	g.beginPath();
	g.arc(0, 0, r * 0.028, 0, TAU);
	g.fill();
}

/** A record turning, the light lying still across its grooves. */
export function drawRecord(c: SceneContext, slot: Slot, x: number, y: number, r: number, ink: RecordInk, glyph: string, alpha: number): void {
	const { ctx, t } = c;
	const disc = cached(slot, c, r * 2, r * 2, (g) => paintDisc(g, r, ink, glyph));
	ctx.save();
	ctx.translate(x, y);
	ctx.save();
	ctx.rotate((c.reduced ? 0.3 : t) * 1.5);
	ctx.globalAlpha = alpha;
	ctx.drawImage(disc, -r, -r, r * 2, r * 2);
	ctx.restore();
	const wobble = c.reduced ? 0 : Math.sin(t * 1.5) * 0.05;
	for (const at of [-0.75, 2.39]) {
		for (let i = 0; i < 5; i++) {
			const half = 0.3 - i * 0.055;
			ctx.globalAlpha = alpha * 0.07;
			ctx.fillStyle = ink.shine;
			ctx.beginPath();
			ctx.arc(0, 0, r * 0.96, at + wobble - half, at + wobble + half);
			ctx.arc(0, 0, r * 0.37, at + wobble + half, at + wobble - half, true);
			ctx.fill();
		}
	}
	ctx.restore();
	ctx.globalAlpha = 1;
}

/** Tone arm resting on the record at (`x`, `y`), riding the warp and creeping toward the label. */
export function drawToneArm(c: SceneContext, x: number, y: number, r: number, color: string, tip: string): void {
	const { ctx, t } = c;
	ctx.save();
	ctx.translate(x + r * 0.2, y - r * 1.16);
	ctx.rotate(0.6 - (c.reduced ? 0.06 : (t % 90) / 900) + Math.sin(t * 1.5) * 0.008);
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineCap = "round";
	ctx.lineWidth = Math.max(1.4, r * 0.035);
	ctx.beginPath();
	ctx.arc(0, 0, r * 0.1, 0, TAU);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(0, -r * 0.16);
	ctx.lineTo(0, r * 0.62);
	ctx.quadraticCurveTo(0, r * 0.78, -r * 0.1, r * 0.9);
	ctx.stroke();
	ctx.fillStyle = tip;
	ctx.translate(-r * 0.12, r * 0.93);
	ctx.rotate(0.65);
	ctx.fillRect(-r * 0.045, -r * 0.08, r * 0.09, r * 0.18);
	ctx.restore();
}

type NotesOptions = { x: number; y: number; n: number; seed: number; rise: number; spread: number; size: number; colors: ReadonlyArray<string>; life?: number };

/** Notes given off one after another from a point, swinging as they climb. */
export function risingNotes(c: SceneContext, o: NotesOptions): void {
	const { ctx, t } = c;
	const life = o.life ?? 7;
	for (let i = 0; i < o.n; i++) {
		const k = mod((c.reduced ? 2 : t) / life + i / o.n, 1);
		const lean = hash2(i, 2, o.seed) - 0.5;
		const x = o.x + lean * o.spread * k * 1.6 + Math.sin(k * 7 + i * 2.1) * o.spread * 0.24 * (0.3 + k) + c.gust * k * 26;
		const y = o.y - o.rise * k ** 0.9;
		const color = o.colors[i % o.colors.length] ?? "#e0c090";
		ctx.fillStyle = color;
		ctx.strokeStyle = color;
		ctx.globalAlpha = Math.sin(Math.min(1, k * 1.04) * Math.PI) ** 0.7 * 0.8;
		drawNote(ctx, x, y, o.size * (0.7 + 0.5 * hash2(i, 3, o.seed)) * (0.6 + 0.5 * k), Math.sin(t * 1.8 + i * 1.4) * 0.3, i % 3 !== 0);
	}
	ctx.globalAlpha = 1;
}

const CURVES: ReadonlyArray<readonly [Point, Point, Point, Point]> = [
	[
		{ x: -0.38, y: -0.36 },
		{ x: -0.32, y: -0.56 },
		{ x: -0.08, y: -0.6 },
		{ x: -0.03, y: -0.42 },
	],
	[
		{ x: -0.03, y: -0.42 },
		{ x: 0, y: -0.2 },
		{ x: 0.02, y: 0.05 },
		{ x: 0.04, y: 0.26 },
	],
	[
		{ x: 0.04, y: 0.26 },
		{ x: 0.06, y: 0.56 },
		{ x: 0.36, y: 0.56 },
		{ x: 0.37, y: 0.28 },
	],
	[
		{ x: 0.37, y: 0.28 },
		{ x: 0.37, y: 0.14 },
		{ x: 0.4, y: 0.06 },
		{ x: 0.48, y: -0.06 },
	],
];

function bezier([a, b, d, e]: readonly [Point, Point, Point, Point], k: number): Point {
	const m = 1 - k;
	return {
		x: m ** 3 * a.x + 3 * m * m * k * b.x + 3 * m * k * k * d.x + k ** 3 * e.x,
		y: m ** 3 * a.y + 3 * m * m * k * b.y + 3 * m * k * k * d.y + k ** 3 * e.y,
	};
}

/** Half the bore at `s` (0 mouthpiece, 1 bell): a cone that flares at the end. */
function bore(s: number): number {
	return 0.014 + s * 0.062 + Math.max(0, (s - 0.82) / 0.18) ** 2 * 0.066;
}

/** The tube of a saxophone as one closed path, about 1 unit tall, centred, mouthpiece up and to the left. */
export function traceSax(ctx: CanvasRenderingContext2D): void {
	const steps = 48;
	const left: Array<Point> = [];
	const right: Array<Point> = [];
	const at = (s: number): Point => {
		const along = Math.min(3.9999, Math.max(0, s) * 4);
		const curve = CURVES[Math.floor(along)] ?? CURVES[3];
		return curve ? bezier(curve, along % 1) : { x: 0, y: 0 };
	};
	for (let i = 0; i <= steps; i++) {
		const s = i / steps;
		const p = at(s);
		const q = at(Math.min(1, s + 0.01));
		const b = at(Math.max(0, s - 0.01));
		const a = Math.atan2(q.y - b.y, q.x - b.x) + Math.PI / 2;
		left.push({ x: p.x + Math.cos(a) * bore(s), y: p.y + Math.sin(a) * bore(s) });
		right.push({ x: p.x - Math.cos(a) * bore(s), y: p.y - Math.sin(a) * bore(s) });
	}
	ctx.beginPath();
	for (const p of [...left, ...right.reverse()]) ctx.lineTo(p.x, p.y);
	ctx.closePath();
}

/** The mouth of the bell. `add` joins it to the current path, so tube and rim are drawn in one go. */
export function traceBell(ctx: CanvasRenderingContext2D, add = false): void {
	if (!add) ctx.beginPath();
	const tilt = 0.59;
	const rim = bore(1);
	ctx.moveTo(0.48 + Math.cos(tilt) * rim, -0.06 + Math.sin(tilt) * rim);
	ctx.ellipse(0.48, -0.06, rim, rim * 0.3, tilt, 0, TAU);
}

/** Key cups down the body of `traceSax`, in the order they are pressed. */
export const SAX_KEYS: ReadonlyArray<Point> = [
	{ x: -0.015, y: -0.26 },
	{ x: 0.0, y: -0.14 },
	{ x: 0.012, y: -0.02 },
	{ x: 0.026, y: 0.1 },
	{ x: 0.045, y: 0.22 },
	{ x: 0.2, y: 0.46 },
];
