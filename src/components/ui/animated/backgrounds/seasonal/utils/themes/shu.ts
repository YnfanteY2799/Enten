import { cached, quietLane, createSlot, fillRidge, type Slot } from "./shared.ts";

import { dragonfly, flock, glow, mod, visit } from "../life.ts";
import { hash2 } from "../math.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type ShuState = { hills: Slot; gate: Slot };

const SLICE = 3;

function paintGate(ctx: CanvasRenderingContext2D, s: number, dark: boolean): void {
	const red = dark ? "#e0583c" : "#b8361e";
	const shade = dark ? "#a83c26" : "#8e2714";
	const ink = dark ? "#8a8071" : "#2a241d";
	const cx = s / 2;
	const top = s * 0.1;

	for (const side of [-1, 1]) {
		const foot = cx + side * s * 0.315;
		const head = cx + side * s * 0.275;
		const half = s * 0.036;
		ctx.fillStyle = red;
		ctx.beginPath();
		ctx.moveTo(head - half * 0.86, top);
		ctx.lineTo(head + half * 0.86, top);
		ctx.lineTo(foot + half, s);
		ctx.lineTo(foot - half, s);
		ctx.fill();
		ctx.fillStyle = shade;
		ctx.beginPath();
		ctx.moveTo(head + half * 0.25, top);
		ctx.lineTo(head + half * 0.86, top);
		ctx.lineTo(foot + half, s);
		ctx.lineTo(foot + half * 0.3, s);
		ctx.fill();
		ctx.fillStyle = ink;
		ctx.fillRect(foot - half * 1.25, s * 0.91, half * 2.5, s * 0.09);
	}

	// Tie beam and the strut that carries the tablet
	ctx.fillStyle = red;
	ctx.fillRect(cx - s * 0.395, s * 0.3, s * 0.79, s * 0.052);
	ctx.fillRect(cx - s * 0.03, s * 0.15, s * 0.06, s * 0.16);
	ctx.fillStyle = shade;
	ctx.fillRect(cx - s * 0.395, s * 0.336, s * 0.79, s * 0.016);

	// Lintel: both layers lift at the ends
	const lintel = (y: number, depth: number, reach: number, color: string): void => {
		ctx.fillStyle = color;
		ctx.beginPath();
		ctx.moveTo(cx - reach, y - s * 0.045);
		ctx.quadraticCurveTo(cx, y + s * 0.03, cx + reach, y - s * 0.045);
		ctx.lineTo(cx + reach - s * 0.025, y - s * 0.045 + depth);
		ctx.quadraticCurveTo(cx, y + s * 0.03 + depth, cx - reach + s * 0.025, y - s * 0.045 + depth);
		ctx.fill();
	};
	lintel(s * 0.1, s * 0.055, s * 0.455, red);
	lintel(s * 0.058, s * 0.046, s * 0.49, ink);
}

/** A koi leaping clear of the water, then the rings it leaves. */
function drawKoi(c: SceneContext, w: number, h: number, water: number): void {
	const leap = visit(c, 11, 1.25, 3);
	const rings = visit(c, 11, 4.4, 3);
	if (!rings) return;
	const { ctx, dark } = c;
	const side = hash2(rings.run, 2, 5) < 0.5 ? -1 : 1;
	const x0 = w * (0.66 + hash2(rings.run, 1, 5) * 0.14) - side * w * 0.07;
	const x1 = x0 + side * w * 0.14;
	const y = water + h * 0.05;
	ctx.strokeStyle = dark ? "#e6dcc6" : "#4a4034";
	ctx.lineWidth = 0.9;
	const age = rings.k * 4.4;
	for (const [x, from] of [
		[x0, 0],
		[x1, 1.1],
	] as const) {
		for (let i = 0; i < 3; i++) {
			const k = (age - from - i * 0.35) / 2.4;
			if (k <= 0 || k >= 1) continue;
			ctx.globalAlpha = (1 - k) * 0.55;
			ctx.beginPath();
			ctx.ellipse(x, y, w * 0.02 + k * w * 0.11, (w * 0.02 + k * w * 0.11) * 0.17, 0, 0, Math.PI * 2);
			ctx.stroke();
		}
		// Droplets thrown up where it breaks the surface
		const splash = (age - from) / 0.6;
		if (splash > 0 && splash < 1) {
			ctx.fillStyle = ctx.strokeStyle;
			ctx.globalAlpha = 0.8 * (1 - splash);
			ctx.beginPath();
			for (let i = 0; i < 6; i++) {
				const dx = (i - 2.5) * w * 0.018 * splash * 1.6;
				const dy = -Math.sin(splash * Math.PI) * h * (0.012 + hash2(i, 4, 9) * 0.014);
				ctx.moveTo(x + dx + 1.2, y + dy);
				ctx.arc(x + dx, y + dy, 1.2, 0, Math.PI * 2);
			}
			ctx.fill();
		}
	}
	if (leap) {
		const s = w * 0.062;
		const rise = h * 0.052;
		ctx.save();
		ctx.beginPath();
		ctx.rect(0, 0, w, y);
		ctx.clip();
		ctx.translate(x0 + (x1 - x0) * leap.k, y + s * 0.3 - Math.sin(leap.k * Math.PI) * rise);
		ctx.scale(side, 1);
		ctx.rotate(-Math.cos(leap.k * Math.PI) * 1.05);
		const wag = Math.sin(leap.k * 24) * s * 0.14;
		ctx.globalAlpha = 0.95;
		ctx.fillStyle = dark ? "#f4ebdc" : "#fffaf0";
		ctx.strokeStyle = dark ? "#8a6a52" : "#8e4a32";
		ctx.lineWidth = 0.6;
		ctx.beginPath();
		ctx.moveTo(s * 0.55, 0);
		ctx.quadraticCurveTo(s * 0.1, -s * 0.3, -s * 0.45, wag * 0.4);
		ctx.lineTo(-s * 0.82, -s * 0.22 + wag);
		ctx.lineTo(-s * 0.7, wag);
		ctx.lineTo(-s * 0.82, s * 0.22 + wag);
		ctx.lineTo(-s * 0.45, wag * 0.4);
		ctx.quadraticCurveTo(s * 0.1, s * 0.28, s * 0.55, 0);
		ctx.fill();
		ctx.stroke();
		ctx.fillStyle = dark ? "#e0583c" : "#c43e20";
		ctx.beginPath();
		ctx.ellipse(s * 0.28, -s * 0.06, s * 0.14, s * 0.08, 0.2, 0, Math.PI * 2);
		ctx.ellipse(-s * 0.14, -s * 0.03, s * 0.15, s * 0.07, -0.1, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}
}

/** A small boat with a lamp in the bow, working its way across the far water. */
function drawBoat(c: SceneContext, w: number, water: number): void {
	const { ctx, t, dark } = c;
	const s = w * 0.05;
	const x = w * 1.2 - mod(w * 0.36 + (c.reduced ? 0 : t * 4.2), w * 1.45);
	const y = water + 3 + Math.sin(t * 1.2) * 0.7;
	glow(ctx, dark ? "255,190,110" : "226,130,50", x - s * 0.95, y - s * 0.42, s * 1.1, 0.75 + 0.15 * Math.sin(t * 4.1));
	for (let i = 0; i < 4; i++)
		glow(ctx, dark ? "255,190,110" : "226,130,50", x - s * 0.95 + Math.sin(t * 2.4 + i * 1.8) * (1 + i), y + 4 + i * 4, s * 0.4, 0.4 - i * 0.08, 0.35);
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(Math.sin(t * 1.2 + 0.6) * 0.03);
	ctx.globalAlpha = dark ? 0.75 : 0.62;
	ctx.fillStyle = dark ? "#9a8d78" : "#3a3229";
	ctx.strokeStyle = ctx.fillStyle;
	ctx.lineWidth = 0.9;
	ctx.beginPath();
	ctx.moveTo(-s, -s * 0.2);
	ctx.quadraticCurveTo(-s * 0.6, s * 0.1, 0, s * 0.1);
	ctx.quadraticCurveTo(s * 0.7, s * 0.1, s * 0.95, -s * 0.16);
	ctx.lineTo(-s, -s * 0.2);
	// The boatman, leaning on his oar
	const row = Math.sin(t * 1.4) * 0.12;
	ctx.moveTo(s * 0.42, -s * 0.1);
	ctx.lineTo(s * (0.5 + row), -s * 0.62);
	ctx.lineTo(s * (0.62 + row), -s * 0.6);
	ctx.lineTo(s * 0.66, -s * 0.1);
	ctx.moveTo(s * (0.4 + row), -s * 0.62);
	ctx.lineTo(s * (0.57 + row), -s * 0.8);
	ctx.lineTo(s * (0.74 + row), -s * 0.6);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(s * (0.56 + row), -s * 0.45);
	ctx.lineTo(s * (1.05 - row * 1.5), s * 0.3);
	ctx.stroke();
	ctx.restore();
}

/** 朱: one vermilion torii standing in still water, its reflection breaking up row by row. A lamp-lit boat, koi and passing birds keep it company. */
export const shu: ScenePainter<ShuState> = {
	id: "shu",
	veil: { light: "rgba(242,237,227,0.1)", dark: "rgba(22,21,17,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "朱",
	init: () => ({ hills: createSlot(), gate: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const size = Math.min(w * 0.6, h * 0.24);
		const water = h * 0.755;
		const x = w * 0.725 - size / 2;

		const hills = cached(s.hills, c, w, h, (g) => {
			const ink = dark ? "#b9ad98" : "#4a4034";
			fillRidge(g, w, h, ink, dark ? 0.07 : 0.08, (px) => water - h * 0.052 - Math.sin(px / 47 + 0.6) * h * 0.016 - Math.sin(px / 19) * 3);
			fillRidge(g, w, h, ink, dark ? 0.08 : 0.1, (px) => water - h * 0.022 - Math.sin(px / 31 + 2.4) * h * 0.011 - Math.sin(px / 13) * 1.6);
			// The bay itself, cut out of the hills
			g.clearRect(0, water, w, h - water);
			const bay = g.createLinearGradient(0, water, 0, h * 0.9);
			bay.addColorStop(0, dark ? "rgba(185,173,152,0.13)" : "rgba(74,64,52,0.12)");
			bay.addColorStop(1, "rgba(120,108,90,0)");
			g.fillStyle = bay;
			g.fillRect(0, water, w, h - water);
		});
		ctx.drawImage(hills, 0, 0, w, h);

		flock(c, { every: 15, length: 9, delay: 2, n: 7, y: 0.6, climb: 0.07, span: w * 0.021, color: dark ? "#d8ccb4" : "#4a4034", alpha: 0.6 });
		drawBoat(c, w, water);
		// Light catching on the swell
		ctx.fillStyle = dark ? "#f0e4cc" : "#fffaf0";
		for (let i = 0; i < 22; i++) {
			const flash = Math.max(0, Math.sin(t * (1.1 + hash2(i, 3, 8)) + i * 2.2)) ** 3;
			ctx.globalAlpha = flash * (dark ? 0.5 : 0.85);
			const near = hash2(i, 2, 8);
			const long = 3 + near * 10;
			ctx.fillRect(w * (0.36 + hash2(i, 1, 8) * 0.66) - long / 2 + Math.sin(t * 0.8 + i) * 3, water + 5 + near ** 1.4 * h * 0.1, long, 1);
		}
		ctx.globalAlpha = 1;

		const gate = cached(s.gate, c, size, size, (g) => paintGate(g, size, dark));
		ctx.globalAlpha = dark ? 0.62 : 0.6;
		ctx.drawImage(gate, x, water - size, size, size);

		// Reflection: the gate upside down, squashed, in rows that slide further apart with depth
		const scale = gate.height / size;
		const depth = size * 0.62;
		for (let y = 0; y < depth; y += SLICE) {
			const k = y / depth;
			const src = size * (1 - k) - SLICE / 0.62;
			if (src < 0) break;
			const slide = Math.sin(y * 0.34 - t * 1.1) * (0.6 + k * 4.5) + Math.sin(y * 0.11 + t * 0.6) * k * 3;
			ctx.globalAlpha = (dark ? 0.34 : 0.32) * (1 - k) ** 1.2;
			ctx.drawImage(gate, 0, src * scale, gate.width, (SLICE / 0.62) * scale, x + slide, water + y, size, SLICE - 0.5);
		}

		// Ripples around the two posts
		ctx.strokeStyle = dark ? "#d8ccb4" : "#4a4034";
		ctx.lineWidth = 0.8;
		for (const side of [-1, 1]) {
			const px = x + size / 2 + side * size * 0.315;
			for (let i = 0; i < 3; i++) {
				const k = (t * 0.2 + i / 3 + (side > 0 ? 0.17 : 0)) % 1;
				ctx.globalAlpha = 0.3 * Math.sin(k * Math.PI);
				ctx.beginPath();
				ctx.ellipse(px, water + 1, size * (0.05 + k * 0.17), size * (0.008 + k * 0.026), 0, 0, Math.PI * 2);
				ctx.stroke();
			}
		}
		drawKoi(c, w, h, water);
		// Mist coming in low over the water
		for (let i = 0; i < 3; i++) {
			const at = mod(i * 0.43 + (c.reduced ? 0 : t * (0.011 + i * 0.004)), 1.5) - 0.25;
			glow(ctx, dark ? "208,198,180" : "255,250,240", w * at, water - h * (0.004 + i * 0.012), w * 0.42, dark ? 0.17 : 0.6, 0.11);
		}
		ctx.globalAlpha = 1;
		// Red dragonflies working the air over the water
		for (const [i, [fx, fy]] of [
			[0.62, 0.71],
			[0.9, 0.74],
		].entries())
			dragonfly(c, {
				x: w * fx,
				y: h * fy,
				reach: w * 0.09,
				s: w * 0.042,
				seed: 11 + i * 5,
				body: dark ? "#e0583c" : "#b8361e",
				wing: dark ? "#f0e4cc" : "#ffffff",
			});
		quietLane(c, dark ? 0.2 : 0.6);
	},
};
