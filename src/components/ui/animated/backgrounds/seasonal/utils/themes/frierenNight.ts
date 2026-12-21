import { cached, quietLane, createSlot, fillRidge, type Slot } from "./shared.ts";
import { drawFlowers, plantFlowers, type Flower } from "./flowers.ts";
import { fireflies, flock, glow, meteor, mod, twinkles } from "../life.ts";
import { mulberry32 } from "../math.ts";
import { crossHill, type WandererInk } from "./figures.ts";

import type { ScenePainter } from "../types.ts";

/** Under the moon the wanderer is a shape against the field, and the staff light is the brightest thing on the hill. */
const WANDERER_NIGHT: WandererInk = { cloak: "#2a3858", fold: "#1a2440", staff: "#7f8fb8", orb: "#fffbe8", orbRgb: "255,236,190" };
const WANDERER_MOONLIT: WandererInk = { cloak: "#3e4a7a", fold: "#2c365e", staff: "#5f5a7a", orb: "#fff4cc", orbRgb: "255,214,130" };

type FrierenNightState = { sky: Slot; land: Slot; flowers: Array<Flower> };

/** 夜葬送: the moon coming up behind a flower field while meteors cross it and lights drift up out of the flowers. */
export const frierenNight: ScenePainter<FrierenNightState> = {
	id: "frieren-night",
	veil: { light: "rgba(232,235,242,0.09)", dark: "rgba(7,13,20,0.1)" },
	fieldGlyphs: "、。・☆",
	kanji: "星",
	init: () => ({ sky: createSlot(), land: createSlot(), flowers: plantFlowers(120, 57, 0.17) }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const ridge = (x: number): number => h * 0.765 + Math.sin(x / 70 + 2.2) * h * 0.012 + Math.sin(x / 23) * 1.4;
		const r = Math.min(w * 0.23, h * 0.085);
		const mx = w * 0.8;
		const my = h * 0.685;

		const sky = cached(s.sky, c, w, h, (g) => {
			const rng = mulberry32(64);
			const dusk = g.createLinearGradient(0, h * 0.36, 0, h * 0.8);
			dusk.addColorStop(0, "rgba(58,79,163,0)");
			dusk.addColorStop(1, dark ? "rgba(86,112,206,0.28)" : "rgba(58,79,163,0.24)");
			g.fillStyle = dusk;
			g.fillRect(0, 0, w, h);
			g.fillStyle = dark ? "#dbe6ff" : "#3a4fa3";
			for (let i = 0; i < 70; i++) {
				g.globalAlpha = 0.2 + rng() * 0.5;
				g.beginPath();
				g.arc(rng() * w, h * (0.3 + rng() * 0.42), 0.4 + rng() ** 3 * 1.1, 0, Math.PI * 2);
				g.fill();
			}
			// Moon, with its maria, cleared first so no star shows through
			g.beginPath();
			g.arc(mx, my, r, 0, Math.PI * 2);
			g.globalAlpha = 1;
			g.globalCompositeOperation = "destination-out";
			g.fill();
			g.globalCompositeOperation = "source-over";
			g.globalAlpha = dark ? 0.74 : 0.88;
			g.fillStyle = dark ? "#dfe7f7" : "#fbfcff";
			g.fill();
			g.clip();
			// Maria as overlapping soft stains, then shade on the side away from the light
			g.globalAlpha = 1;
			const stain = dark ? "98,114,160" : "150,164,204";
			for (let i = 0; i < 26; i++) {
				const a = -2.5 + (rng() - 0.5) * 2.6;
				const d = 0.12 + rng() * 0.6;
				const x = mx + Math.cos(a) * d * r;
				const y = my + Math.sin(a) * d * r * 0.85 + r * 0.12;
				const size = r * (0.12 + rng() * 0.26);
				const sea = g.createRadialGradient(x, y, 0, x, y, size);
				sea.addColorStop(0, `rgba(${stain},0.2)`);
				sea.addColorStop(0.6, `rgba(${stain},0.13)`);
				sea.addColorStop(1, `rgba(${stain},0)`);
				g.fillStyle = sea;
				g.fillRect(x - size, y - size, size * 2, size * 2);
			}
			const limb = g.createRadialGradient(mx - r * 0.35, my - r * 0.35, r * 0.5, mx - r * 0.2, my - r * 0.2, r * 1.35);
			limb.addColorStop(0, `rgba(${stain},0)`);
			limb.addColorStop(1, `rgba(${stain},0.5)`);
			g.fillStyle = limb;
			g.fillRect(mx - r, my - r, r * 2, r * 2);
		});
		ctx.drawImage(sky, 0, 0, w, h);

		twinkles(c, { x0: 0.54, x1: 1, y0: 0.42, y1: 0.68, n: 14, seed: 23, color: dark ? "#eef3ff" : "#3a4fa3", size: w * 0.011 });
		// Meteors on three clocks, so some come alone and some together
		for (const [every, delay] of [
			[7, 1.5],
			[9.5, 4],
			[13, 8.2],
		] as const)
			meteor(c, {
				every,
				length: 1.5,
				delay,
				head: dark ? "rgba(235,242,255,0.95)" : "rgba(58,79,163,0.85)",
				tail: dark ? "rgba(159,184,255,0)" : "rgba(58,79,163,0)",
			});

		// Thin cloud drawing across the moon, and birds against it
		for (let i = 0; i < 2; i++) {
			const at = mod(i * 0.62 + (c.reduced ? 3 : t) * (0.02 + i * 0.008), 1.5) - 0.2;
			glow(ctx, dark ? "14,26,48" : "196,204,232", w * at, my + r * (0.28 - i * 0.6), w * 0.36, dark ? 0.75 : 0.85, 0.13);
		}
		flock(c, { every: 18, length: 11, delay: 5, n: 6, y: 0.7, climb: 0.06, span: w * 0.021, color: dark ? "#1a2742" : "#3a4470", alpha: 0.85 });

		const land = cached(s.land, c, w, h, (g) => fillRidge(g, w, h, dark ? "#0c1726" : "#8c96bd", 1, ridge));
		ctx.globalAlpha = dark ? 0.94 : 0.5;
		ctx.drawImage(land, 0, 0, w, h);
		crossHill(c, ridge, w * 0.115, dark ? WANDERER_NIGHT : WANDERER_MOONLIT);
		drawFlowers(c, s.flowers, ridge, {
			petals: dark ? ["#a98fe0", "#cdb9f5", "#7c88d8"] : ["#6b4e9b", "#8f74c0", "#4d5fa8"],
			core: dark ? "#f1ecff" : "#f4eefc",
			stem: dark ? "#5b7396" : "#56608c",
			alpha: dark ? 0.8 : 0.74,
		});
		fireflies(c, { x0: 0.4, x1: 1, y0: 0.68, y1: 0.87, n: 18, seed: 12, rgb: dark ? "178,206,255" : "96,84,190", size: 2.3 });
		quietLane(c, dark ? 0.35 : 0.85);
	},
};
