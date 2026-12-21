import { glow, mod } from "../life.ts";
import { clamp } from "../math.ts";

import type { SceneContext } from "../types.ts";

/**
 * People who pass through the theme scenes: a wanderer with a lit staff on the flower hills, a rider on the expressway.
 * Both are drawn in a few flat shapes, so they read as silhouettes at the sidebar's 2px dither.
 */

export type WandererInk = { cloak: string; fold: string; staff: string; orb: string; orbRgb: string };

/** Seconds to cross the hill, then the hill stays empty for a while. */
const CROSS_S = 40;
const AWAY_S = 9;
/** The walk is already under way when the scene opens, so the hill is not empty on first look. */
const CROSS_HEAD_START = 14;

/** A hooded wanderer seen side on, leaning on a staff with a small light at its head. `dir` -1 faces left. */
function drawWanderer(c: SceneContext, x: number, y: number, s: number, step: number, dir: 1 | -1, ink: WandererInk): void {
	const { ctx } = c;
	const lift = Math.abs(Math.cos(step)) * s * 0.02;
	const flow = Math.sin(step - 0.8) * 0.03 - c.gust * 0.08 * dir;
	ctx.save();
	ctx.translate(x, y - lift);
	ctx.scale(s * dir, s);
	ctx.lineCap = "round";
	// Feet under the hem, one lifting as the other lands
	ctx.strokeStyle = ink.fold;
	ctx.lineWidth = 0.07;
	ctx.beginPath();
	ctx.moveTo(-0.03, -0.12);
	ctx.lineTo(-0.06 - Math.sin(step) * 0.06, -0.01 - Math.max(0, Math.sin(step)) * 0.05);
	ctx.moveTo(0.04, -0.12);
	ctx.lineTo(0.07 + Math.sin(step) * 0.06, -0.01 - Math.max(0, -Math.sin(step)) * 0.05);
	ctx.stroke();
	// Staff, planted ahead and swinging with the stride
	const plant = Math.sin(step * 0.5) * 0.06;
	const top = { x: -0.3 + plant, y: -1.08 };
	ctx.strokeStyle = ink.staff;
	ctx.lineWidth = 0.045;
	ctx.beginPath();
	ctx.moveTo(top.x, top.y);
	ctx.lineTo(-0.26 - plant, -0.02);
	ctx.stroke();
	// Cloak: narrow at the shoulders, flaring and trailing behind
	ctx.fillStyle = ink.cloak;
	ctx.beginPath();
	ctx.moveTo(-0.08, -0.8);
	ctx.quadraticCurveTo(-0.2, -0.45, -0.2, -0.12);
	ctx.quadraticCurveTo(0.02, -0.07, 0.3 + flow, -0.1);
	ctx.quadraticCurveTo(0.2, -0.5, 0.1, -0.8);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = ink.fold;
	ctx.beginPath();
	ctx.moveTo(0.06, -0.72);
	ctx.quadraticCurveTo(0.12, -0.4, 0.16 + flow * 0.6, -0.1);
	ctx.lineTo(0.3 + flow, -0.1);
	ctx.quadraticCurveTo(0.2, -0.5, 0.1, -0.8);
	ctx.closePath();
	ctx.fill();
	// Arm to the staff
	ctx.strokeStyle = ink.cloak;
	ctx.lineWidth = 0.08;
	ctx.beginPath();
	ctx.moveTo(-0.02, -0.66);
	ctx.lineTo(top.x + (-0.26 - plant - top.x) * 0.38, -0.66);
	ctx.stroke();
	// Hood, its tip falling back
	ctx.fillStyle = ink.cloak;
	ctx.beginPath();
	ctx.ellipse(0, -0.88, 0.12, 0.13, 0, 0, Math.PI * 2);
	ctx.moveTo(0.06, -0.98);
	ctx.quadraticCurveTo(0.2, -0.95, 0.24 + flow, -0.8);
	ctx.quadraticCurveTo(0.14, -0.86, 0.08, -0.78);
	ctx.fill();
	ctx.fillStyle = ink.fold;
	ctx.beginPath();
	ctx.ellipse(-0.06, -0.87, 0.05, 0.08, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
	// The light at the head of the staff, breathing
	const ox = x + top.x * s * dir;
	const oy = y - lift + top.y * s;
	const breath = 0.8 + 0.2 * Math.sin(c.t * 2.3);
	glow(ctx, ink.orbRgb, ox, oy, s * 0.55, 0.7 * breath);
	ctx.fillStyle = ink.orb;
	ctx.beginPath();
	ctx.arc(ox, oy, Math.max(1.2, s * 0.06), 0, Math.PI * 2);
	ctx.fill();
}

/**
 * The wanderer crossing the hill from the right edge toward the middle, on the ridge line, then gone for a while.
 * Stays right of centre, clear of the nav labels. Under reduced motion they stand still on the near slope.
 */
export function crossHill(c: SceneContext, ridge: (x: number) => number, size: number, ink: WandererInk): void {
	const { w, t } = c;
	const from = w * 1.06;
	const to = w * 0.5;
	let u = 0.5;
	let fade = 1;
	if (!c.reduced) {
		const clock = mod(t + CROSS_HEAD_START, CROSS_S + AWAY_S);
		if (clock > CROSS_S) return;
		u = clock / CROSS_S;
		fade = clamp((1 - u) / 0.12, 0, 1);
	}
	const x = from + (to - from) * u;
	c.ctx.globalAlpha = fade;
	drawWanderer(c, x, ridge(x) + size * 0.02, size, c.reduced ? 0 : t * 3.4, -1, ink);
	c.ctx.globalAlpha = 1;
}

export type RiderInk = { tyre: string; body: string; jacket: string; helmet: string; shine: string; tail: string; tailRgb: string };

/**
 * A rider seen from behind, tucked low over the tank, at the foot point `x, y`; `s` is the full height and `bank` the
 * lean in radians. A plain grey machine: the tail lamp is the only colour.
 */
export function drawRider(c: SceneContext, x: number, y: number, s: number, bank: number, ink: RiderInk): void {
	const { ctx } = c;
	ctx.save();
	ctx.globalAlpha *= 0.35;
	ctx.fillStyle = "#000";
	ctx.beginPath();
	ctx.ellipse(x, y, s * 0.26, s * 0.05, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(bank);
	ctx.scale(s, s);
	// Rear tyre and the tail of the machine
	ctx.fillStyle = ink.tyre;
	ctx.beginPath();
	ctx.roundRect(-0.075, -0.36, 0.15, 0.36, 0.06);
	ctx.fill();
	ctx.fillStyle = ink.body;
	ctx.beginPath();
	ctx.moveTo(-0.2, -0.36);
	ctx.lineTo(0.2, -0.36);
	ctx.lineTo(0.13, -0.5);
	ctx.lineTo(-0.13, -0.5);
	ctx.closePath();
	ctx.fill();
	// Knees out against the tank, back low, arms reaching to the bars
	ctx.fillStyle = ink.jacket;
	ctx.beginPath();
	ctx.ellipse(-0.2, -0.44, 0.08, 0.1, 0.3, 0, Math.PI * 2);
	ctx.ellipse(0.2, -0.44, 0.08, 0.1, -0.3, 0, Math.PI * 2);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(-0.17, -0.5);
	ctx.quadraticCurveTo(-0.24, -0.72, -0.12, -0.8);
	ctx.lineTo(0.12, -0.8);
	ctx.quadraticCurveTo(0.24, -0.72, 0.17, -0.5);
	ctx.closePath();
	ctx.fill();
	ctx.strokeStyle = ink.jacket;
	ctx.lineCap = "round";
	ctx.lineWidth = 0.07;
	ctx.beginPath();
	ctx.moveTo(-0.15, -0.74);
	ctx.lineTo(-0.3, -0.62);
	ctx.moveTo(0.15, -0.74);
	ctx.lineTo(0.3, -0.62);
	ctx.stroke();
	// Helmet, with one hard highlight
	ctx.fillStyle = ink.helmet;
	ctx.beginPath();
	ctx.arc(0, -0.88, 0.12, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = ink.shine;
	ctx.beginPath();
	ctx.ellipse(-0.04, -0.93, 0.04, 0.025, -0.5, 0, Math.PI * 2);
	ctx.fill();
	// Tail lamp
	ctx.fillStyle = ink.tail;
	ctx.fillRect(-0.12, -0.42, 0.24, 0.035);
	ctx.restore();
	glow(ctx, ink.tailRgb, x - Math.sin(bank) * s * 0.4, y - Math.cos(bank) * s * 0.4, s * 0.4, 0.9);
}
