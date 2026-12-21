import { cached, quietLane, createSlot, fillRidge, traceRoad, type Slot } from "./shared.ts";
import { journeyHill, journeyRoad } from "./journey.ts";
import { fireflies, glow, meteor, twinkles, wander } from "../life.ts";
import { walkRoad } from "./traveller.ts";
import { mulberry32 } from "../math.ts";

import type { ScenePainter } from "../types.ts";

type JourneyNightState = { sky: Slot; land: Slot };

/** Where the lanterns stand along the road, and on which side. Far to near, so near ones paint last. */
const LANTERNS = [
	{ u: 0.9, side: -1 },
	{ u: 0.7, side: 1 },
	{ u: 0.49, side: -1 },
	{ u: 0.3, side: 1 },
] as const;

function drawLanternPost(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, flame: number, dark: boolean): void {
	const post = s * 3.2;
	const top = y - post * 1.22;

	// Light on the ground, then around the paper
	const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 5);
	pool.addColorStop(0, dark ? "rgba(255,180,94,0.5)" : "rgba(226,120,40,0.42)");
	pool.addColorStop(1, "rgba(255,170,80,0)");
	ctx.fillStyle = pool;
	ctx.globalAlpha = flame * 0.75;
	for (const [cy, squash] of [
		[y, 0.26],
		[y - post, 0.8],
	] as const) {
		ctx.save();
		ctx.translate(x, cy);
		ctx.scale(1, squash);
		ctx.beginPath();
		ctx.arc(0, 0, s * 5, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();
	}

	const wood = dark ? "#80685a" : "#54403a";
	ctx.globalAlpha = dark ? 0.9 : 0.75;
	ctx.strokeStyle = wood;
	ctx.lineWidth = Math.max(0.7, s * 0.16);
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(x, y - post * 1.3);
	ctx.stroke();
	ctx.globalAlpha = flame;
	ctx.fillStyle = dark ? "#ffc37a" : "#e0812f";
	ctx.beginPath();
	ctx.roundRect(x - s * 0.5, top, s, s * 1.45, s * 0.3);
	ctx.fill();
	ctx.globalAlpha = dark ? 0.9 : 0.75;
	ctx.fillStyle = wood;
	ctx.fillRect(x - s * 0.36, top - s * 0.14, s * 0.72, s * 0.2);
	ctx.fillRect(x - s * 0.36, top + s * 1.38, s * 0.72, s * 0.2);
}

/** 夜旅路: the same road after dark, lantern to lantern, under the Milky Way, with one more light moving along it. */
export const journeyNight: ScenePainter<JourneyNightState> = {
	id: "journey-night",
	veil: { light: "rgba(239,233,228,0.09)", dark: "rgba(12,15,28,0.1)" },
	fieldGlyphs: "、。・☆",
	kanji: "灯",
	init: () => ({ sky: createSlot(), land: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const road = journeyRoad(w, h);

		const sky = cached(s.sky, c, w, h, (g) => {
			const rng = mulberry32(101);
			const dusk = g.createLinearGradient(0, h * 0.4, 0, h * 0.86);
			dusk.addColorStop(0, "rgba(60,70,130,0)");
			dusk.addColorStop(0.4, dark ? "rgba(74,84,158,0.2)" : "rgba(70,84,140,0.13)");
			dusk.addColorStop(0.72, dark ? "rgba(214,128,84,0.24)" : "rgba(196,104,58,0.24)");
			dusk.addColorStop(1, "rgba(206,116,70,0)");
			g.fillStyle = dusk;
			g.fillRect(0, 0, w, h);
			// Milky Way: stars packed toward a diagonal, with a dark rift down the middle
			g.fillStyle = dark ? "#f2e9da" : "#2f4f86";
			for (let i = 0; i < 620; i++) {
				const along = rng();
				const off = (rng() + rng() + rng() - 1.5) / 1.5;
				if (Math.abs(off + 0.08) < 0.09 && rng() < 0.75) continue;
				g.globalAlpha = (0.2 + rng() * 0.6) * (1 - Math.abs(off) * 0.6);
				g.beginPath();
				g.arc(w * (1.04 - along * 0.62) + off * w * 0.26, h * (0.42 + along * 0.26) + off * h * 0.03, 0.35 + rng() ** 4 * 1.2, 0, Math.PI * 2);
				g.fill();
			}
		});
		ctx.drawImage(sky, 0, 0, w, h);
		twinkles(c, { x0: 0.52, x1: 1, y0: 0.42, y1: 0.66, n: 13, seed: 31, color: dark ? "#fff4e0" : "#2f4f86", size: w * 0.011 });
		meteor(c, {
			every: 10,
			length: 1.3,
			delay: 3,
			head: dark ? "rgba(255,246,228,0.95)" : "rgba(47,79,134,0.85)",
			tail: dark ? "rgba(255,246,228,0)" : "rgba(47,79,134,0)",
		});

		const land = cached(s.land, c, w, h, (g) => {
			fillRidge(g, w, h, dark ? "#1b2140" : "#a39fb6", 1, (x) => h * 0.69 - Math.sin(x / 48 + 0.6) * h * 0.02 - Math.sin(x / 20) * h * 0.005);
			fillRidge(g, w, h, dark ? "#121729" : "#8a8499", 1, journeyHill(w, h));
			traceRoad(g, road, 60);
			g.globalAlpha = dark ? 0.3 : 0.5;
			g.fillStyle = dark ? "#8a7a78" : "#e6d8cc";
			g.fill();
		});
		ctx.globalAlpha = dark ? 0.9 : 0.42;
		ctx.drawImage(land, 0, 0, w, h);

		for (const [i, lantern] of LANTERNS.entries()) {
			const p = road(lantern.u);
			const size = w * (0.012 + (1 - lantern.u) ** 1.1 * 0.062);
			const flame = 0.82 + 0.12 * Math.sin(t * 2.6 + i * 2.1) + 0.06 * Math.sin(t * 7.3 + i) - Math.abs(c.gust) * 0.18;
			drawLanternPost(ctx, p.x + lantern.side * (p.half + size * 0.9), p.y, size, flame, dark);
			// Moths about the two nearest
			if (i < 2) continue;
			const lx = p.x + lantern.side * (p.half + size * 0.9);
			const ly = p.y - size * 3.2;
			for (let n = 0; n < 3; n++) {
				const fly = wander(t * 2.6, i * 7 + n * 3.3);
				glow(ctx, dark ? "255,236,200" : "120,70,30", lx + fly.x * size * 2.6, ly + fly.y * size * 2.2, 2.6, 0.5 + 0.5 * Math.abs(Math.sin(t * 13 + n)));
			}
		}
		walkRoad(c, road, true);
		fireflies(c, { x0: 0.45, x1: 1, y0: 0.74, y1: 0.87, n: 13, seed: 19, rgb: dark ? "206,240,130" : "130,140,30", size: 2.2 });
		ctx.globalAlpha = 1;
		quietLane(c, dark ? 0.3 : 0.7);
	},
};
