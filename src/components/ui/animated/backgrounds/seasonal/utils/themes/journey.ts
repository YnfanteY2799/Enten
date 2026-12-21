import { cached, quietLane, createSlot, fillRidge, traceRoad, type RoadPoint, type Slot } from "./shared.ts";
import { floaters, flock, glow, mod, strokeBird } from "../life.ts";
import { walkRoad } from "./traveller.ts";
import { mulberry32 } from "../math.ts";

import type { ScenePainter } from "../types.ts";

type JourneyState = { land: Slot };

/** The near hill the road climbs, shared with its night version. */
export function journeyHill(w: number, h: number): (x: number) => number {
	return (x) => h * 0.735 - Math.sin((x / w) * Math.PI * 0.9 + 0.35) * h * 0.035;
}

/** The road, from under the footer (u = 0) over the pass (u = 1). */
export function journeyRoad(w: number, h: number): (u: number) => RoadPoint {
	const crest = journeyHill(w, h)(w * 0.7);
	return (u) => {
		const near = (1 - u) ** 1.6;
		return { x: w * 0.7 + Math.sin(u * Math.PI * 2.15) * w * 0.2 * (1 - u * 0.75), y: crest + (h - crest) * near, half: 1 + w * 0.07 * near };
	};
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, dark: boolean): void {
	const rng = mulberry32(12);
	ctx.strokeStyle = dark ? "#6d5546" : "#5d4636";
	ctx.lineCap = "round";
	for (const [tx, ty, width] of [
		[0, -0.55, 0.09],
		[-0.2, -0.78, 0.05],
		[0.2, -0.82, 0.05],
	] as const) {
		ctx.lineWidth = s * width;
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.quadraticCurveTo(x + s * 0.02, y - s * 0.4, x + tx * s, y + ty * s);
		ctx.stroke();
	}
	ctx.lineCap = "butt";
	// Crown in two tones: shade first, then the lit side, up and to the left
	for (const [color, dx, dy, spread, n] of [
		[dark ? "#3f6b4d" : "#3f6f45", 0.05, 0.05, 1, 46],
		[dark ? "#6ea273" : "#6d9c5c", -0.07, -0.06, 0.8, 34],
	] as const) {
		ctx.fillStyle = color;
		for (let i = 0; i < n; i++) {
			const a = rng() * Math.PI * 2;
			const d = Math.sqrt(rng()) * spread;
			const cx = x + (dx + Math.cos(a) * d * 0.42) * s;
			const cy = y + (dy - 0.88 + Math.sin(a) * d * 0.3) * s;
			ctx.beginPath();
			ctx.ellipse(cx, cy, s * (0.06 + rng() * 0.06), s * (0.04 + rng() * 0.04), rng(), 0, Math.PI * 2);
			ctx.fill();
		}
	}
}

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
	ctx.beginPath();
	ctx.ellipse(x, y, s, s * 0.17, 0, 0, Math.PI * 2);
	ctx.ellipse(x - s * 0.32, y - s * 0.13, s * 0.36, s * 0.2, 0, 0, Math.PI * 2);
	ctx.ellipse(x + s * 0.2, y - s * 0.19, s * 0.42, s * 0.27, 0, 0, Math.PI * 2);
	ctx.fill();
}

/** 旅路: the road between villages, over one green hill after another, and someone walking it. */
export const journey: ScenePainter<JourneyState> = {
	id: "journey",
	veil: { light: "rgba(241,240,230,0.1)", dark: "rgba(18,24,26,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "旅",
	init: () => ({ land: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;

		ctx.fillStyle = dark ? "#b9cfdd" : "#ffffff";
		for (const [y, size, speed, offset, alpha] of [
			[0.535, 0.24, 7, 0.62, 1],
			[0.595, 0.15, 4.5, 0.2, 0.7],
		] as const) {
			const span = w * (1 + size * 2.4);
			ctx.globalAlpha = alpha * (dark ? 0.17 : 0.62);
			drawCloud(ctx, ((offset * span + t * speed) % span) - w * size * 1.2, h * y, w * size);
		}
		ctx.globalAlpha = 1;

		const land = cached(s.land, c, w, h, (g) => {
			const haze = g.createLinearGradient(0, h * 0.36, 0, h * 0.72);
			haze.addColorStop(0, "rgba(80,140,190,0)");
			haze.addColorStop(1, dark ? "rgba(110,165,205,0.17)" : "rgba(86,146,194,0.24)");
			g.fillStyle = haze;
			g.fillRect(0, h * 0.36, w, h * 0.5);
			const hill = journeyHill(w, h);
			const road = journeyRoad(w, h);
			for (const [color, alpha, ridge] of [
				[dark ? "#6f9ab4" : "#6d9bbd", 0.3, (x: number): number => h * 0.655 - Math.sin(x / 52 + 0.4) * h * 0.022 - Math.sin(x / 21) * h * 0.006],
				[dark ? "#5f9488" : "#6ba08c", 0.36, (x: number): number => h * 0.69 - Math.sin(x / 44 + 3.2) * h * 0.02],
				[dark ? "#5d8f62" : "#6f9c55", 0.38, hill],
			] as const) {
				// Clear what the nearer hill covers, so tones do not stack up
				g.globalCompositeOperation = "destination-out";
				fillRidge(g, w, h, "#000", 1, ridge);
				g.globalCompositeOperation = "source-over";
				fillRidge(g, w, h, color, alpha, ridge);
			}
			// Road, with the verge worn on the side away from the light
			traceRoad(g, road, 60);
			g.globalAlpha = dark ? 0.5 : 0.85;
			g.fillStyle = dark ? "#c7b393" : "#f1e4c8";
			g.fill();
			g.globalAlpha = dark ? 0.4 : 0.45;
			g.strokeStyle = dark ? "#7d5b40" : "#a3774a";
			g.lineWidth = 0.9;
			g.beginPath();
			for (let i = 0; i <= 60; i++) {
				const p = road(i / 60);
				g.lineTo(p.x + p.half, p.y);
			}
			g.stroke();
			// The tree and the shadow it casts to the right
			const tx = w * 0.9;
			const ty = hill(tx) + h * 0.012;
			g.globalAlpha = dark ? 0.3 : 0.2;
			g.fillStyle = dark ? "#0a1210" : "#23402c";
			g.beginPath();
			g.ellipse(tx + w * 0.05, ty + 2, w * 0.11, h * 0.005, 0.06, 0, Math.PI * 2);
			g.fill();
			g.globalAlpha = dark ? 0.72 : 0.78;
			drawTree(g, tx, ty, Math.min(w * 0.3, h * 0.1), dark);
		});
		ctx.drawImage(land, 0, 0, w, h);
		// Cloud shadow sliding over the fields
		glow(ctx, dark ? "6,14,12" : "40,74,52", w * (mod((c.reduced ? 5 : t) * 0.045, 1) * 1.9 - 0.45), h * 0.775, w * 0.46, dark ? 0.45 : 0.24, 0.34);
		walkRoad(c, journeyRoad(w, h), false);

		// Dandelion seed on the wind, and leaves off the tree
		floaters(c, { n: 18, seed: 33, vx: -13, vy: -6, from: 1.6, to: 3 }, (x, y, size, turn, i) => {
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(Math.sin(turn) * 0.5);
			ctx.globalAlpha = dark ? 0.6 : 0.85;
			ctx.strokeStyle = dark ? "#e8efe2" : i % 3 === 0 ? "#8fae6a" : "#ffffff";
			ctx.lineWidth = 0.7;
			ctx.beginPath();
			ctx.moveTo(0, size * 1.5);
			ctx.lineTo(0, 0);
			for (let p = -2; p <= 2; p++) {
				ctx.moveTo(0, 0);
				ctx.lineTo(Math.sin(p * 0.5) * size, -Math.cos(p * 0.5) * size);
			}
			ctx.stroke();
			ctx.restore();
		});

		flock(c, { every: 16, length: 10, delay: 3, n: 9, y: 0.585, climb: 0.06, span: w * 0.02, color: dark ? "#ece7da" : "#1d2a22", alpha: 0.5 });
		// Two birds working the updraft
		ctx.strokeStyle = dark ? "#ece7da" : "#1d2a22";
		ctx.lineWidth = 1.1;
		ctx.globalAlpha = 0.5;
		for (let i = 0; i < 2; i++) {
			const bx = w * (0.62 + i * 0.1) + Math.cos(t * 0.36 + i * 0.9) * w * 0.2;
			const by = h * (0.6 + i * 0.012) + Math.sin(t * 0.36 + i * 0.9) * h * 0.022;
			const span = w * (0.026 - i * 0.006);
			const flap = Math.sin(t * 8 + i * 2) * Math.max(0, Math.sin(t * 0.7 + i * 1.4));
			ctx.beginPath();
			strokeBird(ctx, bx, by, span, flap);
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
		quietLane(c, dark ? 0.35 : 0.72);
	},
};
