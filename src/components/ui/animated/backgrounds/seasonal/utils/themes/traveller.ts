import { glow } from "../life.ts";
import { clamp } from "../math.ts";

import type { SceneContext } from "../types.ts";
import type { RoadPoint } from "./shared.ts";

/** Seconds to walk from the footer to the pass, then a short empty road before the next one comes by. */
const WALK_S = 46;
const REST_S = 5;
/** The walk is already under way when the scene opens. */
const HEAD_START_S = 11;

function drawWalker(c: SceneContext, x: number, y: number, s: number, step: number, lantern: boolean): void {
	const { ctx, dark } = c;
	const cloak = lantern ? (dark ? "#5a4a5e" : "#5b4a58") : dark ? "#a06a4a" : "#9a5a38";
	const fold = lantern ? (dark ? "#3c3044" : "#413440") : dark ? "#7a4c34" : "#74402a";
	ctx.save();
	ctx.translate(x, y - Math.abs(Math.cos(step)) * s * 0.025);
	ctx.rotate(Math.sin(step) * 0.025);
	ctx.scale(s, s);
	ctx.lineCap = "round";
	// Legs, seen from behind: one foot lifts as the other lands
	ctx.strokeStyle = dark ? "#3a2c28" : "#4a342a";
	ctx.lineWidth = 0.085;
	ctx.beginPath();
	ctx.moveTo(-0.08, -0.22);
	ctx.lineTo(-0.085, -0.02 - Math.max(0, Math.sin(step)) * 0.09);
	ctx.moveTo(0.08, -0.22);
	ctx.lineTo(0.085, -0.02 - Math.max(0, -Math.sin(step)) * 0.09);
	ctx.stroke();
	// Staff, or the pole the lantern hangs from
	ctx.strokeStyle = dark ? "#8a6f54" : "#6b4c34";
	ctx.lineWidth = 0.035;
	ctx.beginPath();
	if (lantern) {
		ctx.moveTo(0.16, -0.46);
		ctx.lineTo(0.44, -0.66);
	} else {
		const plant = Math.sin(step * 0.5) * 0.05;
		ctx.moveTo(0.27 + plant, -0.86);
		ctx.lineTo(0.31 - plant, -0.01);
	}
	ctx.stroke();
	const sway = Math.sin(step - 0.6) * 0.025 + c.gust * 0.07;
	ctx.fillStyle = cloak;
	ctx.beginPath();
	ctx.moveTo(-0.13, -0.72);
	ctx.quadraticCurveTo(-0.23, -0.45, -0.22 + sway, -0.15);
	ctx.quadraticCurveTo(sway, -0.1, 0.22 + sway, -0.15);
	ctx.quadraticCurveTo(0.23, -0.45, 0.13, -0.72);
	ctx.fill();
	ctx.fillStyle = fold;
	ctx.beginPath();
	ctx.moveTo(0.05, -0.7);
	ctx.quadraticCurveTo(0.14, -0.4, 0.1 + sway, -0.13);
	ctx.lineTo(0.22 + sway, -0.15);
	ctx.quadraticCurveTo(0.23, -0.45, 0.13, -0.72);
	ctx.fill();
	// Pack with a bedroll on top
	ctx.fillStyle = dark ? "#c2a06a" : "#b88a4a";
	ctx.beginPath();
	ctx.roundRect(-0.13, -0.64, 0.26, 0.3, 0.05);
	ctx.fill();
	ctx.fillStyle = dark ? "#8fae8a" : "#5f8058";
	ctx.beginPath();
	ctx.roundRect(-0.17, -0.71, 0.34, 0.1, 0.05);
	ctx.fill();
	// Wide straw hat
	ctx.fillStyle = dark ? "#e0c48c" : "#d8b066";
	ctx.beginPath();
	ctx.moveTo(-0.27, -0.77);
	ctx.quadraticCurveTo(-0.1, -0.88, 0, -1);
	ctx.quadraticCurveTo(0.1, -0.88, 0.27, -0.77);
	ctx.quadraticCurveTo(0, -0.7, -0.27, -0.77);
	ctx.fill();
	ctx.restore();
	if (lantern) {
		const swing = Math.sin(step * 0.5) * 0.05;
		const lx = x + s * (0.46 + swing);
		const ly = y - s * 0.5;
		const flame = 0.88 + 0.12 * Math.sin(c.t * 5.1);
		glow(ctx, dark ? "255,182,96" : "228,124,44", lx, ly, s * 0.95, 0.85 * flame);
		glow(ctx, dark ? "255,182,96" : "228,124,44", x + s * 0.2, y, s * 1.2, 0.55 * flame, 0.24);
		ctx.fillStyle = dark ? "#ffd79a" : "#e88a34";
		ctx.beginPath();
		ctx.ellipse(lx, ly, s * 0.07, s * 0.095, 0, 0, Math.PI * 2);
		ctx.fill();
	}
}

/** The cat that has decided to come along: trotting, tail up. */
function drawCompanion(c: SceneContext, x: number, y: number, s: number, step: number): void {
	const { ctx, dark } = c;
	ctx.save();
	ctx.translate(x, y - Math.abs(Math.sin(step * 1.7)) * s * 0.05);
	ctx.scale(s, s);
	ctx.fillStyle = dark ? "#e9dcc8" : "#4a3a34";
	ctx.strokeStyle = ctx.fillStyle;
	ctx.lineCap = "round";
	ctx.lineWidth = 0.1;
	ctx.beginPath();
	ctx.moveTo(0, -0.42);
	ctx.quadraticCurveTo(0.04, -0.8, 0.16 + Math.sin(step) * 0.1, -1.05);
	for (const side of [-1, 1]) {
		ctx.moveTo(side * 0.13, -0.2);
		ctx.lineTo(side * 0.13, -Math.max(0, side * Math.sin(step * 1.7)) * 0.12);
	}
	ctx.stroke();
	ctx.beginPath();
	ctx.ellipse(0, -0.36, 0.23, 0.24, 0, 0, Math.PI * 2);
	ctx.ellipse(0, -0.64, 0.17, 0.15, 0, 0, Math.PI * 2);
	ctx.moveTo(-0.17, -0.66);
	ctx.lineTo(-0.15, -0.9);
	ctx.lineTo(-0.03, -0.76);
	ctx.moveTo(0.17, -0.66);
	ctx.lineTo(0.15, -0.9);
	ctx.lineTo(0.03, -0.76);
	ctx.fill();
	ctx.restore();
}

/**
 * Someone walking the Journey road away from us, getting smaller until the pass takes them, with a cat a few steps
 * behind. `lantern` is the night version.
 */
export function walkRoad(c: SceneContext, road: (u: number) => RoadPoint, lantern: boolean): void {
	const { ctx, w, t } = c;
	const clock = (c.reduced ? 4 : t) + HEAD_START_S;
	const u = (clock % (WALK_S + REST_S)) / WALK_S;
	if (u >= 1) return;
	const tall = (at: number): number => w * (0.028 + 0.17 * (1 - at) ** 1.6);
	const step = t * 5.2;
	const gone = clamp((1 - u) / 0.05, 0, 1);
	ctx.globalAlpha = gone;
	// The cat walks behind, so nearer to us: paint it last
	const at = road(u);
	ctx.fillStyle = "rgba(0,0,0,0.22)";
	ctx.beginPath();
	ctx.ellipse(at.x - at.half * 0.1, at.y, tall(u) * 0.3, tall(u) * 0.06, 0, 0, Math.PI * 2);
	ctx.fill();
	drawWalker(c, at.x - at.half * 0.1, at.y, tall(u), step, lantern);
	const back = u - 0.045;
	if (back > 0) {
		const cat = road(back);
		ctx.globalAlpha = gone;
		drawCompanion(c, cat.x + cat.half * 0.35, cat.y, tall(back) * 0.3, step);
	}
	ctx.globalAlpha = 1;
}
