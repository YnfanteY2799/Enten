import { cached, createSlot, quietLane, type Point, type Slot } from "../themes/shared.ts";
import { floaters, flock, glow } from "../life.ts";
import { clamp, mulberry32 } from "../math.ts";

import type { ScenePainter } from "../types.ts";

/** Seconds the sun takes to clear the mountain when the scene first opens. */
const SUNRISE_S = 7;

type ShogatsuState = { mountain: Slot; clouds: Array<Slot> };

/** Cloud bands across the foot of the mountain: centre, height, length (in widths) and drift. Far to near. */
const CLOUDS = [
	{ x: 0.96, y: -0.3, len: 0.5, drift: 4, phase: 0.4 },
	{ x: 0.5, y: -0.13, len: 0.62, drift: 6, phase: 2.2 },
	{ x: 0.92, y: 0.0, len: 0.72, drift: 8, phase: 4.1 },
] as const;

function paintFuji(ctx: CanvasRenderingContext2D, mw: number, mh: number, dark: boolean): void {
	const rng = mulberry32(3776);
	const peak = mw * 0.5;
	const crater = mw * 0.052;
	// Slope: steep at the crater, easing out to a long skirt
	const line = (k: number): number => crater + (mw * 0.5 - crater) * k ** 1.55;

	const outline = (): void => {
		ctx.beginPath();
		ctx.moveTo(peak - crater, 0);
		ctx.quadraticCurveTo(peak - crater * 0.5, mh * 0.02, peak - crater * 0.1, mh * 0.008);
		ctx.quadraticCurveTo(peak + crater * 0.5, mh * 0.028, peak + crater, 0);
		for (let i = 1; i <= 30; i++) ctx.lineTo(peak + line(i / 30), (mh * i) / 30);
		for (let i = 30; i >= 0; i--) ctx.lineTo(peak - line(i / 30), (mh * i) / 30);
		ctx.closePath();
	};

	const body = ctx.createLinearGradient(0, 0, 0, mh);
	body.addColorStop(0, dark ? "#4a5a86" : "#4c6190");
	body.addColorStop(0.55, dark ? "#33406a" : "#6d81a8");
	body.addColorStop(1, dark ? "rgba(40,48,82,0)" : "rgba(130,146,180,0)");
	ctx.fillStyle = body;
	outline();
	ctx.fill();
	ctx.save();
	outline();
	ctx.clip();

	// Snow: tongues running down the gullies
	ctx.fillStyle = dark ? "#eef1f6" : "#fbfaf7";
	ctx.beginPath();
	ctx.moveTo(0, -2);
	ctx.lineTo(0, mh * 0.2);
	const tongues = 13;
	for (let i = 0; i <= tongues; i++) {
		const u = i / tongues;
		const x = peak + (u * 2 - 1) * mw * 0.27;
		ctx.lineTo(x - mw * 0.012, mh * (0.25 + rng() * 0.06));
		ctx.lineTo(x, mh * (0.36 + rng() * 0.17 - Math.abs(u - 0.5) * 0.14));
		ctx.lineTo(x + mw * 0.01, mh * (0.25 + rng() * 0.05));
	}
	ctx.lineTo(mw, -2);
	ctx.fill();

	// Dawn on the side facing the sun, blue shadow on the other
	const light = ctx.createLinearGradient(peak - mw * 0.2, 0, peak + mw * 0.2, 0);
	light.addColorStop(0, dark ? "rgba(28,38,78,0.55)" : "rgba(64,84,132,0.34)");
	light.addColorStop(0.46, "rgba(60,76,124,0.05)");
	light.addColorStop(0.56, "rgba(236,120,80,0.05)");
	light.addColorStop(1, dark ? "rgba(240,120,80,0.6)" : "rgba(226,96,58,0.42)");
	ctx.fillStyle = light;
	ctx.fillRect(0, 0, mw, mh * 0.8);
	// Gullies
	ctx.strokeStyle = dark ? "#222c50" : "#50648f";
	ctx.lineWidth = 0.7;
	for (let i = 0; i < 26; i++) {
		const u = rng() * 2 - 1;
		const from = 0.12 + rng() * 0.3;
		const to = from + 0.12 + rng() * 0.3;
		ctx.globalAlpha = 0.2 + rng() * 0.3;
		ctx.beginPath();
		ctx.moveTo(peak + u * line(from), mh * from);
		ctx.lineTo(peak + u * line(to), mh * to);
		ctx.stroke();
	}
	ctx.restore();
}

/** One band of 源氏雲, the flat gold-leaf clouds of folding screens: stacked bars with round ends. */
function paintCloud(ctx: CanvasRenderingContext2D, cw: number, ch: number, seed: number, dark: boolean): void {
	const rng = mulberry32(seed);
	const gold = ctx.createLinearGradient(0, 0, 0, ch);
	gold.addColorStop(0, dark ? "#e9c877" : "#d9b25a");
	gold.addColorStop(1, dark ? "#a8823a" : "#bf9440");
	const bar = ch / 3;
	const shape = new Path2D();
	shape.roundRect(cw * 0.2, 0, cw * 0.5, bar * 1.1, bar * 0.55);
	shape.roundRect(0, bar * 0.92, cw * 0.82, bar * 1.1, bar * 0.55);
	shape.roundRect(cw * 0.3, bar * 1.84, cw * 0.7, bar * 1.1, bar * 0.55);
	shape.rect(cw * 0.28, bar * 0.5, cw * 0.34, bar);
	shape.rect(cw * 0.38, bar * 1.45, cw * 0.36, bar);
	ctx.fillStyle = gold;
	ctx.fill(shape);
	ctx.save();
	ctx.clip(shape);
	// Leaf: overlapping squares never lie quite evenly
	for (let i = 0; i < 70; i++) {
		ctx.globalAlpha = 0.06 + rng() * 0.14;
		ctx.fillStyle = rng() < 0.5 ? "#fff0bf" : "#7c5a1e";
		ctx.fillRect(rng() * cw, rng() * ch, 3 + rng() * 9, 2 + rng() * 4);
	}
	ctx.restore();
}

const bend = (a: Point, b: Point, d: Point, k: number): Point => ({
	x: (1 - k) ** 2 * a.x + 2 * (1 - k) * k * b.x + k * k * d.x,
	y: (1 - k) ** 2 * a.y + 2 * (1 - k) * k * b.y + k * k * d.y,
});

/** A red-crowned crane flying left, wings open. `beat` is the wing, -1 down to 1 up. */
function drawCrane(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, beat: number, dark: boolean): void {
	const white = dark ? "#f3efe6" : "#fffdf8";
	const ink = dark ? "#2a2c38" : "#2b2a30";
	const edge = dark ? "#8d8f9c" : "#6f6a6c";
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(-0.1);
	ctx.scale(s, s);
	ctx.lineCap = "round";
	ctx.lineJoin = "round";

	// The far wing reaches forward and the near one back, so the pair opens as a V
	const wing = (near: boolean): void => {
		const front: Point = { x: near ? -0.1 : -0.15, y: -0.02 };
		const back: Point = { x: near ? 0.17 : 0.06, y: 0 };
		const tip: Point = { x: near ? 0.5 : -0.3, y: -0.08 - beat * (near ? 0.56 : 0.5) };
		const wrist: Point = { x: near ? 0.04 : -0.24, y: tip.y * 0.8 - 0.1 };
		const hem: Point = { x: near ? 0.44 : 0.1, y: tip.y * 0.38 };
		// Feathers: black along the arm, white out at the hand
		const feathers = 11;
		for (const pass of [0, 1]) {
			for (let i = 0; i <= feathers; i++) {
				const k = i / feathers;
				const from = bend(front, wrist, tip, k);
				const to = bend(back, hem, tip, k);
				const reach = 1.12 + k * 0.3;
				ctx.strokeStyle = pass === 0 ? edge : k < 0.5 ? ink : white;
				ctx.lineWidth = (0.062 - k * 0.026) * (pass === 0 ? 1.35 : 1);
				ctx.beginPath();
				ctx.moveTo(from.x, from.y);
				ctx.lineTo(from.x + (to.x - from.x) * reach + k * 0.05 * (near ? 1 : -0.4), from.y + (to.y - from.y) * reach + k * 0.03);
				ctx.stroke();
			}
		}
		// Coverts over the roots of the feathers
		ctx.fillStyle = white;
		ctx.beginPath();
		ctx.moveTo(front.x, front.y);
		ctx.quadraticCurveTo(wrist.x, wrist.y, tip.x, tip.y);
		ctx.quadraticCurveTo((hem.x * 2 + wrist.x) / 3, (hem.y * 2 + wrist.y) / 3, back.x * 0.6 + front.x * 0.4, 0.01);
		ctx.closePath();
		ctx.fill();
		ctx.strokeStyle = edge;
		ctx.lineWidth = 0.014;
		ctx.beginPath();
		ctx.moveTo(front.x, front.y);
		ctx.quadraticCurveTo(wrist.x, wrist.y, tip.x, tip.y);
		ctx.stroke();
	};

	wing(false);
	// Legs trail behind
	ctx.strokeStyle = dark ? "#6d6f7c" : ink;
	ctx.lineWidth = 0.018;
	ctx.beginPath();
	ctx.moveTo(0.2, 0.01);
	ctx.lineTo(0.62, 0.07);
	ctx.moveTo(0.2, 0.03);
	ctx.lineTo(0.58, 0.1);
	ctx.stroke();
	// Body and tail, then the long neck stretched ahead
	ctx.fillStyle = white;
	ctx.strokeStyle = edge;
	ctx.lineWidth = 0.014;
	ctx.beginPath();
	ctx.moveTo(-0.26, -0.02);
	ctx.bezierCurveTo(-0.14, -0.09, 0.1, -0.08, 0.31, 0.0);
	ctx.bezierCurveTo(0.14, 0.09, -0.12, 0.09, -0.26, -0.02);
	ctx.fill();
	ctx.stroke();
	for (const [color, width] of [
		[edge, 0.062],
		[ink, 0.044],
	] as const) {
		ctx.strokeStyle = color;
		ctx.lineWidth = width;
		ctx.beginPath();
		ctx.moveTo(-0.22, -0.015);
		ctx.bezierCurveTo(-0.34, -0.01, -0.4, -0.08, -0.53, -0.075);
		ctx.stroke();
	}
	ctx.strokeStyle = dark ? "#b9b29a" : "#6b6448";
	ctx.lineWidth = 0.02;
	ctx.beginPath();
	ctx.moveTo(-0.55, -0.072);
	ctx.lineTo(-0.67, -0.055);
	ctx.stroke();
	ctx.fillStyle = "#e0442a";
	ctx.beginPath();
	ctx.ellipse(-0.535, -0.098, 0.034, 0.022, 0, 0, Math.PI * 2);
	ctx.fill();
	wing(true);
	ctx.restore();
}

/** 正月: 初日の出, the year's first sunrise behind Fuji, with gold-leaf clouds and a pair of cranes. */
export const shogatsu: ScenePainter<ShogatsuState> = {
	id: "shogatsu",
	veil: { light: "rgba(247,242,232,0.1)", dark: "rgba(20,14,14,0.1)" },
	fieldGlyphs: "、。・○",
	kanji: "正",
	init: () => ({ mountain: createSlot(), clouds: CLOUDS.map(createSlot) }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const unit = Math.min(w, h * 0.34);
		const foot = h * 0.815;
		const mw = unit * 1.24;
		const mh = unit * 0.56;
		const peakX = w * 0.68;
		const r = unit * 0.2;
		const risen = c.reduced ? 1 : 1 - (1 - clamp(t / SUNRISE_S, 0, 1)) ** 3;
		const sun = { x: w * 0.8, y: foot - mh - r * 0.12 + (1 - risen) * r * 1.9 };

		// Sky warmed by the sun, then slow rays
		const sky = ctx.createRadialGradient(sun.x, sun.y, r * 0.6, sun.x, sun.y, unit * 0.95);
		sky.addColorStop(0, dark ? "rgba(236,104,66,0.36)" : "rgba(224,86,48,0.28)");
		sky.addColorStop(0.45, dark ? "rgba(226,130,70,0.13)" : "rgba(230,130,70,0.12)");
		sky.addColorStop(1, "rgba(230,140,80,0)");
		ctx.fillStyle = sky;
		ctx.fillRect(sun.x - unit, sun.y - unit, unit * 2, unit * 2);
		ctx.save();
		ctx.translate(sun.x, sun.y);
		ctx.rotate(c.reduced ? 0 : t * 0.045);
		const ray = ctx.createRadialGradient(0, 0, r, 0, 0, unit * 0.82);
		ray.addColorStop(0, dark ? "rgba(244,140,90,0.2)" : "rgba(214,76,42,0.17)");
		ray.addColorStop(1, "rgba(240,130,80,0)");
		ctx.fillStyle = ray;
		for (let i = 0; i < 16; i++) {
			ctx.rotate(Math.PI / 8);
			ctx.globalAlpha = c.reduced ? 1 : 0.75 + 0.25 * Math.sin(t * 0.9 + i * 2.4);
			ctx.beginPath();
			ctx.moveTo(0, 0);
			ctx.lineTo(unit, -unit * 0.085);
			ctx.lineTo(unit, unit * 0.085);
			ctx.fill();
		}
		ctx.restore();
		glow(ctx, dark ? "255,150,96" : "240,120,70", sun.x, sun.y, r * (1.75 + (c.reduced ? 0 : 0.12 * Math.sin(t * 1.1))), 0.5);
		const disc = ctx.createLinearGradient(0, sun.y - r, 0, sun.y + r);
		disc.addColorStop(0, dark ? "#f0583a" : "#d63a1e");
		disc.addColorStop(1, dark ? "#f4935a" : "#ea7a42");
		ctx.globalAlpha = dark ? 0.9 : 0.82;
		ctx.fillStyle = disc;
		ctx.beginPath();
		ctx.arc(sun.x, sun.y, r, 0, Math.PI * 2);
		ctx.fill();

		const mountain = cached(s.mountain, c, mw, mh, (g) => paintFuji(g, mw, mh, dark));
		ctx.globalAlpha = dark ? 0.86 : 0.8;
		ctx.drawImage(mountain, peakX - mw / 2, foot - mh, mw, mh);

		for (const [i, cloud] of CLOUDS.entries()) {
			const slot = s.clouds[i];
			if (!slot) continue;
			const cw = unit * cloud.len;
			const ch = unit * 0.1;
			const art = cached(slot, c, cw, ch, (g) => paintCloud(g, cw, ch, 60 + i, dark));
			const x = w * cloud.x - cw / 2 + (c.reduced ? 0 : Math.sin(t * 0.2 + cloud.phase) * cloud.drift * 2.6);
			ctx.globalAlpha = dark ? 0.5 + i * 0.1 : 0.55 + i * 0.08;
			ctx.drawImage(art, x, foot - ch * 0.7 + unit * cloud.y, cw, ch);
		}
		ctx.globalAlpha = 1;
		flock(c, { every: 17, length: 11, delay: 5, n: 7, y: 0.545, climb: 0.05, span: unit * 0.02, color: dark ? "#f3efe6" : "#5a4a52", alpha: 0.7 });
		quietLane(c, dark ? 0.62 : 0.8);

		// Flakes of gold leaf, catching the light as they turn
		floaters(c, { n: 16, seed: 17, vx: -5, vy: 11, from: 1.4, to: 3.4 }, (x, y, size, turn, i) => {
			const face = Math.cos(turn * 1.6);
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(turn);
			ctx.scale(Math.max(0.18, Math.abs(face)), 1);
			ctx.globalAlpha = (0.4 + 0.5 * Math.max(0, face)) * (x < w * 0.52 ? 0.4 : 1);
			ctx.fillStyle = face > 0.8 ? (dark ? "#fff0bf" : "#e6bd5c") : i % 2 === 0 ? (dark ? "#e0b860" : "#c2963c") : dark ? "#b98f42" : "#a67c2c";
			ctx.fillRect(-size / 2, -size / 2, size, size);
			ctx.restore();
		});

		// The pair ride the air in slow loops, beating then gliding, the follower a little behind the beat
		ctx.globalAlpha = dark ? 0.92 : 0.9;
		for (const [i, crane] of [
			{ x: 0.71, y: 0.47, s: 0.27 },
			{ x: 0.84, y: 0.29, s: 0.19 },
		].entries()) {
			const beat = c.reduced ? 0.7 : 0.35 + 0.65 * Math.sin(t * 2.3 - i * 0.9) * (0.5 + 0.5 * Math.sin(t * 0.42 + i));
			const bob = c.reduced ? 0 : Math.sin(t * 0.52 + i * 1.6) * unit * 0.035;
			drawCrane(
				ctx,
				w * crane.x + (c.reduced ? 0 : Math.sin(t * 0.26 + i) * unit * 0.085),
				foot - mh - unit * crane.y + bob - beat * 1.5,
				unit * crane.s,
				beat,
				dark,
			);
		}
		ctx.globalAlpha = 1;
	},
};
