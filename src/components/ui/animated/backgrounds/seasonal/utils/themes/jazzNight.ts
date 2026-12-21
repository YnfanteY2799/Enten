import { count, fillParticles, resizeKeep, step, type ParticleState, type Seed } from "../particles.ts";
import { drawCat, glow, mod, tube } from "../life.ts";
import { risingNotes, SAX_KEYS, traceBell, traceSax } from "./sound.ts";
import { hash2, INK_FONT } from "../math.ts";
import { quietLane } from "./shared.ts";

import type { ScenePainter } from "../types.ts";

function dropP(rng: () => number, w: number, h: number): Seed {
	return {
		x: rng() * w,
		y: rng() * h,
		vx: -22 - rng() * 12,
		vy: 210 + rng() * 120,
		s: 7 + rng() * 9,
		r: 0,
		vr: 0,
		a: 0.2 + rng() * 0.3,
		kind: 0,
		phase: rng() * Math.PI * 2,
	};
}

/** 夜ジャズ: a club sign in the rain, a neon sax playing itself, all of it again in the wet street. */
export const jazzNight: ScenePainter<ParticleState> = {
	id: "jazz-night",
	veil: { light: "rgba(226,230,240,0.09)", dark: "rgba(8,10,18,0.1)" },
	fieldGlyphs: "、。｜ヽ",
	kanji: "夜",
	init: (w, h, rng) => ({ particles: fillParticles(count(h, 34, 58), w, h, rng, dropP), w, h }),
	resize: (s, w, h, rng) => resizeKeep(s, w, h, rng, dropP, count(h, 34, 58)),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const unit = Math.min(w, h * 0.34);
		const street = h * 0.795;
		const pink = dark ? "255,104,160" : "190,44,104";
		const gold = dark ? "255,196,92" : "184,112,20";
		const cyan = dark ? "84,220,226" : "10,124,136";
		const sax = { x: w * 0.65, y: street - unit * 0.4, s: unit * 0.5, lit: tube(c, 13, 5) };
		const sign = { x: w * 0.91, y: street - unit * 1.2, size: unit * 0.135, lit: tube(c, 9, 2.5) };

		// The wall the signs hang on, picked out by their light
		const wall = ctx.createLinearGradient(w * 0.35, 0, w * 0.6, 0);
		wall.addColorStop(0, dark ? "rgba(26,30,48,0)" : "rgba(90,100,130,0)");
		wall.addColorStop(1, dark ? "rgba(26,30,48,0.7)" : "rgba(90,100,130,0.16)");
		ctx.fillStyle = wall;
		// Fading in from above, so the wall has no top edge, only darkness gathering toward the street
		const wallTop = street - unit * 1.3;
		for (let i = 0; i < 8; i++) {
			ctx.globalAlpha = (i + 1) / 8;
			ctx.fillRect(w * 0.35, wallTop + (i * unit * 0.5) / 8, w * 0.65, (unit * 0.5) / 8 + 0.5);
		}
		ctx.globalAlpha = 1;
		ctx.fillRect(w * 0.35, wallTop + unit * 0.5, w * 0.65, street - wallTop - unit * 0.5);
		ctx.strokeStyle = dark ? "#3a4262" : "#8490ac";
		ctx.lineWidth = 0.7;
		for (let row = 0; row < 15; row++) {
			const y = street - unit * 0.066 * (row + 1);
			for (let i = 0; i < 5; i++) {
				if (hash2(row, i, 3) < 0.45) continue;
				const x = w * (0.52 + (i + (row % 2) * 0.5) * 0.11);
				ctx.globalAlpha = 0.14 + hash2(row, i, 4) * 0.2;
				ctx.strokeRect(x, y, w * 0.105, unit * 0.06);
			}
		}
		glow(ctx, gold, sax.x, sax.y, unit * 0.52, (dark ? 0.34 : 0.22) * sax.lit);
		glow(ctx, pink, sign.x, sign.y + unit * 0.28, unit * 0.36, (dark ? 0.38 : 0.24) * sign.lit, 1.5);

		const paintSigns = (strength: number, blur: boolean): void => {
			ctx.save();
			ctx.translate(sax.x, sax.y);
			ctx.rotate(0.08);
			ctx.scale(sax.s, sax.s);
			traceSax(ctx);
			traceBell(ctx, true);
			ctx.lineJoin = "round";
			ctx.strokeStyle = `rgb(${gold})`;
			if (blur) {
				ctx.globalAlpha = 0.28 * sax.lit * strength;
				ctx.lineWidth = 0.075;
				ctx.stroke();
			}
			ctx.globalAlpha = sax.lit * strength;
			ctx.lineWidth = 0.026;
			ctx.stroke();
			ctx.strokeStyle = dark ? "#fff3d6" : "#f7dca4";
			ctx.lineWidth = 0.009;
			ctx.stroke();
			// The keys light in runs, so it seems to be playing
			for (const [i, key] of SAX_KEYS.entries()) {
				const on = c.reduced ? 0.7 : 0.25 + 0.75 * Math.max(0, Math.sin(t * 4.2 + i * 1.9));
				ctx.globalAlpha = on * strength;
				ctx.fillStyle = `rgb(${cyan})`;
				ctx.beginPath();
				ctx.arc(key.x, key.y, 0.03, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.restore();
			ctx.textAlign = "center";
			ctx.textBaseline = "middle";
			ctx.font = `700 ${String(Math.round(sign.size))}px ${INK_FONT}`;
			for (const [i, glyph] of ["ジ", "ャ", "ズ"].entries()) {
				const y = sign.y + i * sign.size * 1.22 + sign.size * 0.6;
				ctx.fillStyle = `rgb(${pink})`;
				if (blur) {
					ctx.globalAlpha = 0.3 * sign.lit * strength;
					for (const off of [-1.6, 1.6]) ctx.fillText(glyph, sign.x + off, y);
				}
				ctx.globalAlpha = sign.lit * strength;
				ctx.fillText(glyph, sign.x, y);
			}
			// An arrow that counts you in to the door
			const beat = c.reduced ? 2 : Math.floor(t * 2.4) % 4;
			for (let i = 0; i < 3; i++) {
				ctx.globalAlpha = (beat === i || beat === 3 ? 1 : 0.28) * strength;
				ctx.strokeStyle = `rgb(${cyan})`;
				ctx.lineWidth = 1.6;
				const y = sign.y + sign.size * 4.3 + i * 6;
				ctx.beginPath();
				ctx.moveTo(sign.x - 5, y);
				ctx.lineTo(sign.x, y + 4);
				ctx.lineTo(sign.x + 5, y);
				ctx.stroke();
			}
		};
		paintSigns(1, true);

		// The street: the same signs upside down, broken up by the rain
		const depth = unit * 0.42;
		ctx.save();
		ctx.beginPath();
		for (let y = 0; y < depth; y += 4) ctx.rect(0, street + y, w, 2.6);
		ctx.clip();
		ctx.translate(Math.sin(t * 1.7) * 1.6, street * 1.55);
		ctx.scale(1, -0.55);
		ctx.transform(1, 0, Math.sin(t * 1.1) * 0.025, 1, 0, 0);
		paintSigns(dark ? 0.34 : 0.26, false);
		ctx.restore();
		glow(ctx, gold, sax.x, street + unit * 0.06, unit * 0.44, 0.32 * sax.lit, 0.2);
		glow(ctx, pink, sign.x, street + unit * 0.1, unit * 0.3, 0.32 * sign.lit, 0.2);

		// Steam off a grating, taking the colour of the sign it passes
		for (let i = 0; i < 7; i++) {
			const k = mod((c.reduced ? 3 : t) * 0.1 + i / 7, 1);
			const x = w * 0.54 + Math.sin(k * 4 + i * 1.3) * w * 0.05 * (0.4 + k) + c.gust * k * 30;
			glow(ctx, dark ? "196,190,222" : "120,122,150", x, street - k * unit * 0.6, unit * (0.06 + k * 0.17), Math.sin(k * Math.PI) * 0.2);
		}
		drawCat(c, w * 0.89, street + 3, unit * 0.14, dark ? "#0b0e18" : "#39415a", dark ? "#ffcf6a" : "#ffe3a0");
		risingNotes(c, {
			x: sax.x + sax.s * 0.46,
			y: sax.y - sax.s * 0.1,
			n: 5,
			seed: 6,
			rise: h * 0.17,
			spread: w * 0.22,
			size: w * 0.034,
			colors: [`rgb(${gold})`, `rgb(${pink})`, `rgb(${cyan})`],
			life: 5,
		});

		ctx.strokeStyle = dark ? "#a9b7d8" : "#4a5870";
		ctx.lineWidth = 0.9;
		for (const p of s.particles) {
			step(p, c.dt, w, h, 8, c);
			ctx.globalAlpha = p.a * p.z;
			ctx.beginPath();
			ctx.moveTo(p.x, p.y);
			ctx.lineTo(p.x + (p.vx + c.wind) * 0.04, p.y + p.s);
			ctx.stroke();
		}
		// Rings where it lands
		for (let i = 0; i < 12 && !c.reduced; i++) {
			const clock = t * 1.5 + i * 0.37;
			const k = clock % 1;
			const run = Math.floor(clock);
			const x = w * (0.35 + hash2(run, i, 2) * 0.65);
			ctx.globalAlpha = (1 - k) * 0.5;
			ctx.beginPath();
			ctx.ellipse(x, street + 3 + hash2(run, i, 5) * depth * 0.8, 1 + k * 7, (1 + k * 7) * 0.28, 0, 0, Math.PI * 2);
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
		quietLane(c, dark ? 0.4 : 0.7);
	},
};
