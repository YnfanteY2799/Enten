import { glow, mod, visit } from "./life.ts";
import { hash2 } from "./math.ts";

import type { CitySkyline } from "./cityLights.ts";
import type { SceneContext } from "./types.ts";

/** What moves through the Tokyo scenes: traffic, trains, aircraft and the warning lights on the roofs. */

/** Red lamps on the tall buildings, breathing out of step. */
export function drawBeacons(c: SceneContext, skyline: CitySkyline): void {
	const { ctx, t, dark } = c;
	for (const [i, b] of skyline.buildings.entries()) {
		if (b.tower === 0) continue;
		const lit = c.reduced ? 0.6 : Math.max(0, Math.sin(t * 1.9 + i * 1.7));
		const x = b.x + b.w * 0.35 + Math.max(2, b.w * 0.18) / 2;
		const y = b.y - b.tower;
		glow(ctx, dark ? "255,70,70" : "210,30,40", x, y, 7, lit * 0.85);
		ctx.globalAlpha = 0.35 + lit * 0.65;
		ctx.fillStyle = dark ? "#ff8a80" : "#c41428";
		ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
	}
	ctx.globalAlpha = 1;
}

/** Cars along the wet street at the foot of the skyline: headlights one way, tail lights the other, each with its streak on the road. */
export function drawTraffic(c: SceneContext, skyline: CitySkyline): void {
	const { ctx, t, dark } = c;
	const { w, base } = skyline;
	for (let i = 0; i < 11; i++) {
		const away = i % 2 === 0;
		const pace = (away ? 1 : -1) * (24 + hash2(i, 1, 4) * 26);
		const x = mod(hash2(i, 2, 4) * (w + 40) + t * pace, w + 40) - 20;
		const y = base + (away ? 3 : 8);
		const rgb = away ? (dark ? "255,74,66" : "206,30,34") : dark ? "255,240,206" : "255,196,96";
		for (const lamp of [-2, 2]) {
			glow(ctx, rgb, x + lamp, y, 3.6, 0.95);
			glow(ctx, rgb, x + lamp + Math.sin(t * 3 + i) * 0.6, y + 8, 2.2, 0.5, 3.4);
		}
	}
}

type TrainInk = { body: string; stripe: string; glass: string; light: string };

/** A lit train running along the rails at `y`, from either side, its windows sliding over the ground beneath. */
export function drawTrain(c: SceneContext, y: number, ink: TrainInk, delay: number): void {
	const pass = visit(c, 13, 5.2, delay);
	if (!pass) return;
	const { ctx, w } = c;
	const side = pass.run % 2 === 0 ? -1 : 1;
	const car = w * 0.3;
	const cars = 4;
	const tall = w * 0.062;
	const span = w + car * cars + 40;
	const nose = side < 0 ? w + 20 - pass.k * span : -20 + pass.k * span;
	ctx.save();
	ctx.translate(nose, y - Math.abs(Math.sin(c.t * 11)) * 0.4);
	ctx.scale(-side, 1);
	// Now the train always trails off to the right of the nose
	const beam = ctx.createLinearGradient(0, 0, -w * 0.4, 0);
	beam.addColorStop(0, `rgba(${ink.light},0.5)`);
	beam.addColorStop(1, `rgba(${ink.light},0)`);
	ctx.fillStyle = beam;
	ctx.beginPath();
	ctx.moveTo(0, -tall * 0.5);
	ctx.lineTo(-w * 0.4, -tall * 0.95);
	ctx.lineTo(-w * 0.4, tall * 0.55);
	ctx.lineTo(0, -tall * 0.15);
	ctx.fill();
	for (let i = 0; i < cars; i++) {
		const x = i * car;
		ctx.globalAlpha = 0.95;
		ctx.fillStyle = ink.body;
		ctx.beginPath();
		ctx.roundRect(x + 0.8, -tall, car - 1.6, tall, i === 0 ? [tall * 0.6, 1.5, 1, tall * 0.2] : i === cars - 1 ? [1.5, tall * 0.4, tall * 0.2, 1] : 1.5);
		ctx.fill();
		ctx.fillStyle = ink.stripe;
		ctx.fillRect(x + 1.2, -tall * 0.27, car - 2.4, tall * 0.11);
		ctx.fillStyle = ink.glass;
		for (let p = 0; p < 6; p++) {
			if (i === 0 && p === 0) continue;
			ctx.fillRect(x + car * (0.07 + p * 0.152), -tall * 0.78, car * 0.11, tall * 0.4);
		}
		ctx.globalAlpha = 0.24;
		ctx.fillRect(x + 3, tall * 0.3, car - 6, tall * 0.5);
	}
	glow(ctx, ink.light, 0, -tall * 0.32, tall * 0.9, 0.95);
	glow(ctx, "255,50,50", car * cars, -tall * 0.35, tall * 0.6, 0.9);
	ctx.restore();
	ctx.globalAlpha = 1;
}

/** An airliner high over the roofs: a steady light, a red one, and a white strobe about once a second. */
export function drawPlane(c: SceneContext, delay: number): void {
	const pass = visit(c, 25, 17, delay);
	if (!pass) return;
	const { ctx, w, h, t, dark } = c;
	const x = w * (1.08 - pass.k * 1.2);
	const y = h * (0.555 - pass.k * 0.06);
	ctx.fillStyle = dark ? "#aeb6c8" : "#4a505e";
	ctx.globalAlpha = 0.8;
	ctx.beginPath();
	ctx.ellipse(x, y, 5, 0.9, 0.12, 0, Math.PI * 2);
	ctx.moveTo(x + 0.5, y);
	ctx.lineTo(x + 3, y - 2.6);
	ctx.lineTo(x + 2.2, y);
	ctx.moveTo(x + 4, y);
	ctx.lineTo(x + 6, y - 2.2);
	ctx.lineTo(x + 5, y + 0.4);
	ctx.fill();
	glow(ctx, "255,70,70", x + 1, y + 0.6, 4, Math.max(0, Math.sin(t * 3.4)));
	glow(ctx, dark ? "255,255,255" : "255,236,180", x - 4.5, y, 4.5, 0.55 + 0.45 * Math.max(0, Math.sin(t * 6)) ** 8);
	ctx.globalAlpha = 1;
}
