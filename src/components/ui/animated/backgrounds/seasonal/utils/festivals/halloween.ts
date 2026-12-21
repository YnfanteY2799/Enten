import { cached, createSlot, fillRidge, quietLane, type Slot } from "../themes/shared.ts";
import { drawCat, floaters, glow, visit } from "../life.ts";
import { drawMaple } from "../sprites.ts";
import { mulberry32 } from "../math.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type HalloweenState = { moon: Slot; tree: Slot; pumpkins: Array<Slot> };

/** Back to front. `x` in widths, `y` and `size` in scene units from the ground line. */
const PUMPKINS = [
	{ x: 0.9, y: 0.0, size: 0.15, face: 1, tilt: 0.09 },
	{ x: 0.56, y: 0.025, size: 0.12, face: 2, tilt: -0.12 },
	{ x: 0.72, y: 0.06, size: 0.24, face: 0, tilt: 0 },
] as const;

function paintMoon(ctx: CanvasRenderingContext2D, d: number, dark: boolean): void {
	const rng = mulberry32(31);
	const r = d / 2;
	const body = ctx.createRadialGradient(r * 0.8, r * 0.75, r * 0.1, r, r, r);
	body.addColorStop(0, dark ? "#fbe9bd" : "#f4d796");
	body.addColorStop(1, dark ? "#d99a52" : "#d8964a");
	ctx.beginPath();
	ctx.arc(r, r, r - 0.5, 0, Math.PI * 2);
	ctx.fillStyle = body;
	ctx.fill();
	ctx.clip();
	ctx.fillStyle = "#8f5a2a";
	for (let i = 0; i < 18; i++) {
		const a = rng() * Math.PI * 2;
		const at = Math.sqrt(rng()) * r * 0.85;
		const s = r * (0.05 + rng() ** 2 * 0.26);
		ctx.globalAlpha = 0.07 + rng() * 0.1;
		ctx.beginPath();
		ctx.ellipse(r + Math.cos(a) * at, r + Math.sin(a) * at, s, s * 0.8, rng() * 3, 0, Math.PI * 2);
		ctx.fill();
	}
}

/** Room kept above the crown, as a fraction of the tree, so no twig is cut off. */
const CROWN = 0.3;

/** A dead tree leaning in from the right edge. */
function paintTree(ctx: CanvasRenderingContext2D, tw: number, th: number, dark: boolean): void {
	const rng = mulberry32(1034);
	ctx.translate(0, th * CROWN);
	ctx.strokeStyle = dark ? "#4d3d58" : "#3f3049";
	ctx.lineCap = "round";
	const grow = (x: number, y: number, angle: number, width: number, len: number, depth: number): void => {
		let a = angle;
		let px = x;
		let py = y;
		const steps = 5;
		for (let i = 0; i < steps; i++) {
			a += (rng() - 0.5) * 0.62;
			const nx = px + Math.cos(a) * len;
			const ny = py + Math.sin(a) * len;
			ctx.lineWidth = Math.max(0.6, width * (1 - (i / steps) * 0.55));
			ctx.beginPath();
			ctx.moveTo(px, py);
			ctx.lineTo(nx, ny);
			ctx.stroke();
			px = nx;
			py = ny;
			if (depth < 4 && i > 0) grow(px, py, a + (rng() < 0.5 ? -1 : 1) * (0.55 + rng() * 0.6), width * 0.5, len * (0.58 + rng() * 0.16), depth + 1);
		}
	};
	// Trunk with a flared root, then the limbs
	ctx.fillStyle = ctx.strokeStyle;
	ctx.beginPath();
	ctx.moveTo(tw * 0.8, th);
	ctx.quadraticCurveTo(tw * 0.885, th * 0.93, tw * 0.875, th * 0.62);
	ctx.lineTo(tw * 0.94, th * 0.62);
	ctx.quadraticCurveTo(tw * 0.955, th * 0.93, tw * 1.04, th);
	ctx.fill();
	grow(tw * 0.905, th * 0.64, -Math.PI * 0.6, tw * 0.06, th * 0.1, 1);
	grow(tw * 0.9, th * 0.7, -Math.PI * 0.8, tw * 0.036, th * 0.07, 1);
	// The root sinks into the ground mist instead of ending on a line
	ctx.globalCompositeOperation = "destination-out";
	const sink = ctx.createLinearGradient(0, th * 0.9, 0, th);
	sink.addColorStop(0, "rgba(0,0,0,0)");
	sink.addColorStop(1, "rgba(0,0,0,1)");
	ctx.fillStyle = sink;
	ctx.fillRect(0, th * 0.9, tw, th * 0.1);
}

function paintPumpkin(ctx: CanvasRenderingContext2D, s: number, dark: boolean): void {
	const cx = s / 2;
	const cy = s * 0.58;
	const ry = s * 0.36;
	// Ribs, outside in, so the middle ones sit on top
	for (const [off, rx, tone] of [
		[-0.3, 0.17, 0],
		[0.3, 0.17, 0],
		[-0.17, 0.19, 1],
		[0.17, 0.19, 1],
		[0, 0.17, 2],
	] as const) {
		const skin = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
		const tones = dark ? ["#a9501c", "#c8641f", "#dd7a2a"] : ["#b85a1e", "#d06d22", "#e0822e"];
		skin.addColorStop(0, tones[tone] ?? "#c8641f");
		skin.addColorStop(1, dark ? "#6b2c12" : "#94410f");
		ctx.fillStyle = skin;
		ctx.beginPath();
		ctx.ellipse(cx + off * s, cy, rx * s, ry * (1 - Math.abs(off) * 0.35), 0, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.strokeStyle = dark ? "#6d7a48" : "#5d6b38";
	ctx.lineCap = "round";
	ctx.lineWidth = s * 0.07;
	ctx.beginPath();
	ctx.moveTo(cx, cy - ry * 0.95);
	ctx.quadraticCurveTo(cx - s * 0.01, cy - ry * 1.2, cx + s * 0.07, cy - ry * 1.4);
	ctx.stroke();
}

/** The carved face, lit from inside. Drawn each frame because the candle flickers. */
function drawFace(ctx: CanvasRenderingContext2D, s: number, face: number, flame: number): void {
	const eye = s * 0.085;
	ctx.fillStyle = "#ffd071";
	ctx.globalAlpha = flame;
	ctx.beginPath();
	for (const side of [-1, 1]) {
		const x = side * s * 0.16;
		const y = -s * 0.04;
		if (face === 1) {
			ctx.moveTo(x + eye, y);
			ctx.arc(x, y, eye * 0.85, 0, Math.PI * 2);
		} else {
			ctx.moveTo(x - eye, y + eye * 0.7);
			ctx.lineTo(x + side * eye * 0.35, y - eye);
			ctx.lineTo(x + eye, y + eye * 0.7);
			ctx.closePath();
		}
	}
	// A grin with two teeth left in, or a small round "oh"
	if (face === 2) {
		ctx.moveTo(s * 0.075, s * 0.16);
		ctx.ellipse(0, s * 0.16, s * 0.075, s * 0.06, 0, 0, Math.PI * 2);
	} else {
		ctx.moveTo(-s * 0.25, s * 0.09);
		ctx.lineTo(-s * 0.1, s * 0.145);
		ctx.lineTo(-s * 0.09, s * 0.185);
		ctx.lineTo(-s * 0.03, s * 0.195);
		ctx.lineTo(-s * 0.025, s * 0.155);
		ctx.lineTo(s * 0.08, s * 0.15);
		ctx.lineTo(s * 0.25, s * 0.09);
		ctx.quadraticCurveTo(s * 0.17, s * 0.255, s * 0.06, s * 0.262);
		ctx.lineTo(s * 0.05, s * 0.225);
		ctx.lineTo(0, s * 0.228);
		ctx.lineTo(-s * 0.005, s * 0.268);
		ctx.quadraticCurveTo(-s * 0.17, s * 0.255, -s * 0.25, s * 0.09);
	}
	ctx.fill();
}

/** `flap` runs -1 (wings down) to 1 (wings up). */
function drawBat(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, flap: number, bank: number): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(bank);
	ctx.beginPath();
	ctx.ellipse(0, 0, s * 0.11, s * 0.2, 0, 0, Math.PI * 2);
	ctx.moveTo(-s * 0.1, -s * 0.12);
	ctx.lineTo(-s * 0.085, -s * 0.32);
	ctx.lineTo(0, -s * 0.18);
	ctx.lineTo(s * 0.085, -s * 0.32);
	ctx.lineTo(s * 0.1, -s * 0.12);
	ctx.fill();
	for (const side of [-1, 1]) {
		const tip = -flap * s * 0.4;
		ctx.beginPath();
		ctx.moveTo(side * s * 0.06, -s * 0.1);
		ctx.quadraticCurveTo(side * s * 0.4, tip - s * 0.22, side * s * 0.95, tip);
		ctx.quadraticCurveTo(side * s * 0.74, tip * 0.5 + s * 0.02, side * s * 0.66, tip * 0.4 + s * 0.2);
		ctx.quadraticCurveTo(side * s * 0.48, s * 0.02, side * s * 0.36, s * 0.19);
		ctx.quadraticCurveTo(side * s * 0.22, s * 0.04, side * s * 0.06, s * 0.14);
		ctx.fill();
	}
	ctx.restore();
}

function drawMist(c: SceneContext, ground: number, unit: number): void {
	const { ctx, w, t, dark } = c;
	for (let i = 0; i < 3; i++) {
		const x = w * (0.3 + i * 0.32) + (c.reduced ? 0 : Math.sin(t * 0.22 + i * 2) * w * 0.2);
		ctx.save();
		ctx.translate(x, ground + unit * (0.02 + i * 0.035));
		ctx.scale(1, 0.15);
		const r = unit * 0.5;
		const fog = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
		fog.addColorStop(0, dark ? "rgba(190,170,214,0.2)" : "rgba(110,90,130,0.16)");
		fog.addColorStop(1, "rgba(170,150,200,0)");
		ctx.fillStyle = fog;
		ctx.fillRect(-r, -r, r * 2, r * 2);
		ctx.restore();
	}
}

/** A small ghost that rises behind the hill, looks about and sinks again, somewhere else each time. */
function drawGhost(c: SceneContext, ground: number, unit: number): void {
	const pass = visit(c, 15, 8.5, 3);
	if (!pass) return;
	const { ctx, w, t, dark } = c;
	const up = Math.sin(pass.k * Math.PI) ** 0.7;
	const s = unit * 0.115;
	const x = w * ([0.64, 0.88, 0.76][pass.run % 3] ?? 0.64) + Math.sin(t * 0.8) * s * 0.5;
	const y = ground - unit * 0.06 - up * unit * 0.24 + Math.sin(t * 1.7) * 2;
	glow(ctx, dark ? "214,206,240" : "150,130,180", x, y, s * 1.9, up * 0.35);
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(Math.sin(t * 0.9) * 0.12);
	ctx.globalAlpha = up * (dark ? 0.82 : 0.9);
	ctx.fillStyle = dark ? "#e6e0f2" : "#fbf8ff";
	ctx.beginPath();
	ctx.moveTo(-s * 0.42, s * 0.5);
	ctx.bezierCurveTo(-s * 0.5, -s * 0.85, s * 0.5, -s * 0.85, s * 0.42, s * 0.5);
	// The hem ripples
	for (let i = 0; i < 4; i++) {
		const right = s * (0.42 - i * 0.21);
		const dip = s * (0.5 + 0.12 * Math.sin(t * 3 + i * 1.5));
		ctx.quadraticCurveTo(right - s * 0.05, dip + s * 0.16, right - s * 0.21, s * 0.5);
	}
	ctx.fill();
	ctx.fillStyle = "#3a2c45";
	ctx.beginPath();
	const look = Math.sin(t * 0.7) * s * 0.06;
	ctx.ellipse(-s * 0.13 + look, -s * 0.16, s * 0.055, s * 0.085, 0, 0, Math.PI * 2);
	ctx.ellipse(s * 0.13 + look, -s * 0.16, s * 0.055, s * 0.085, 0, 0, Math.PI * 2);
	ctx.ellipse(look, s * 0.06, s * 0.05, s * 0.06, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

/** A witch on her broom, crossing in front of the moon. */
function drawWitch(c: SceneContext, moon: { x: number; y: number }, unit: number): void {
	const pass = visit(c, 27, 7.5, 9);
	if (!pass) return;
	const { ctx, w, t, dark } = c;
	const s = unit * 0.085;
	const x = w * 1.15 - pass.k * w * 1.45;
	ctx.save();
	ctx.translate(x, moon.y - unit * 0.03 + Math.sin(pass.k * 7) * unit * 0.05);
	ctx.rotate(Math.cos(pass.k * 7) * 0.14);
	ctx.fillStyle = dark ? "#241a2c" : "#2c2035";
	ctx.strokeStyle = ctx.fillStyle;
	ctx.lineWidth = s * 0.08;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(-s * 0.95, 0);
	ctx.lineTo(s * 0.7, s * 0.12);
	ctx.stroke();
	ctx.beginPath();
	ctx.moveTo(s * 0.6, s * 0.1);
	ctx.lineTo(s * 1.25, -s * 0.06);
	ctx.lineTo(s * 1.3, s * 0.34);
	ctx.fill();
	const cape = Math.sin(t * 8) * s * 0.07;
	ctx.beginPath();
	ctx.moveTo(-s * 0.3, s * 0.02);
	ctx.quadraticCurveTo(-s * 0.36, -s * 0.5, -s * 0.12, -s * 0.62);
	ctx.quadraticCurveTo(s * 0.3, -s * 0.45, s * 0.75, -s * 0.28 + cape);
	ctx.quadraticCurveTo(s * 0.4, -s * 0.05, s * 0.2, s * 0.08);
	ctx.fill();
	ctx.beginPath();
	ctx.arc(-s * 0.2, -s * 0.68, s * 0.13, 0, Math.PI * 2);
	ctx.moveTo(-s * 0.46, -s * 0.72);
	ctx.lineTo(s * 0.1, -s * 0.8);
	ctx.lineTo(s * 0.24, -s * 1.22);
	ctx.lineTo(-s * 0.26, -s * 0.86);
	ctx.fill();
	ctx.restore();
}

/** ハロウィン: three lit pumpkins under a dead tree, bats and a witch crossing a low harvest moon, a ghost that will not stay down. */
export const halloween: ScenePainter<HalloweenState> = {
	id: "halloween",
	veil: { light: "rgba(238,230,226,0.1)", dark: "rgba(16,11,20,0.1)" },
	fieldGlyphs: "、。・ヽ",
	kanji: "夜",
	init: () => ({ moon: createSlot(), tree: createSlot(), pumpkins: PUMPKINS.map(createSlot) }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const unit = Math.min(w, h * 0.34);
		const ground = h * 0.8;
		const r = unit * 0.235;
		const moon = { x: w * 0.71, y: ground - unit * 0.64 };

		const halo = ctx.createRadialGradient(moon.x, moon.y, r * 0.8, moon.x, moon.y, r * 2.7);
		halo.addColorStop(0, dark ? "rgba(240,168,90,0.34)" : "rgba(222,140,60,0.28)");
		halo.addColorStop(1, "rgba(200,120,90,0)");
		ctx.fillStyle = halo;
		ctx.fillRect(moon.x - r * 2.7, moon.y - r * 2.7, r * 5.4, r * 5.4);
		const disc = cached(s.moon, c, r * 2, r * 2, (g) => paintMoon(g, r * 2, dark));
		ctx.globalAlpha = dark ? 0.82 : 0.78;
		ctx.drawImage(disc, moon.x - r, moon.y - r, r * 2, r * 2);

		drawWitch(c, moon, unit);

		ctx.globalAlpha = 1;
		const hill = dark ? "#3a2c45" : "#6d5878";
		fillRidge(ctx, w, h, hill, dark ? 0.34 : 0.2, (x) => ground - unit * 0.07 - Math.sin(x / 43 + 1) * unit * 0.03);
		drawGhost(c, ground, unit);
		const tw = unit * 0.78;
		const th = unit * 1.02;
		const tree = cached(s.tree, c, tw, th * (1 + CROWN), (g) => paintTree(g, tw, th, dark));
		ctx.globalAlpha = dark ? 0.95 : 0.78;
		ctx.drawImage(tree, w * 1.06 - tw, ground - th * (1 + CROWN) + unit * 0.02, tw, th * (1 + CROWN));
		const near = (x: number): number => ground - unit * 0.005 - Math.sin(x / 57 + 2.4) * unit * 0.018;
		ctx.save();
		fillRidge(ctx, w, h, dark ? "#2a1f33" : "#5a4665", dark ? 0.75 : 0.28, near);
		// The ground fades out before the footer
		ctx.globalCompositeOperation = "destination-out";
		const fade = ctx.createLinearGradient(0, ground + unit * 0.06, 0, h * 0.95);
		fade.addColorStop(0, "rgba(0,0,0,0)");
		fade.addColorStop(1, "rgba(0,0,0,1)");
		ctx.globalAlpha = 1;
		ctx.fillStyle = fade;
		ctx.fillRect(0, ground + unit * 0.06, w, h);
		ctx.restore();

		for (const [i, pumpkin] of PUMPKINS.entries()) {
			const slot = s.pumpkins[i];
			if (!slot) continue;
			const size = unit * pumpkin.size;
			const x = w * pumpkin.x;
			// Each pumpkin gives a little hop now and then
			const hop = visit(c, 9.5, 0.6, 2 + i * 3.1);
			const lift = hop ? Math.abs(Math.sin(hop.k * Math.PI * 2)) * (1 - hop.k * 0.55) * size * 0.2 : 0;
			const y = ground + unit * pumpkin.y - size * 0.34 - lift;
			const flame = c.reduced ? 0.95 : 0.86 + 0.09 * Math.sin(t * 2.3 + i * 2.2) + 0.05 * Math.sin(t * 7.1 + i * 1.3);
			const glow = ctx.createRadialGradient(x, y, 0, x, y, size * 1.15);
			glow.addColorStop(0, dark ? "rgba(255,160,64,0.5)" : "rgba(240,140,50,0.34)");
			glow.addColorStop(1, "rgba(255,150,60,0)");
			ctx.globalAlpha = flame;
			ctx.fillStyle = glow;
			ctx.fillRect(x - size * 1.15, y - size * 1.15, size * 2.3, size * 2.3);
			const art = cached(slot, c, size, size, (g) => paintPumpkin(g, size, dark));
			// The big one has a cat on it, who puts up with the hopping
			if (pumpkin.face === 0) drawCat(c, x - size * 0.2, y - size * 0.3, unit * 0.125, dark ? "#17101d" : "#33263d", "#ffd35c");
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(pumpkin.tilt + (hop ? Math.sin(hop.k * Math.PI * 4) * 0.09 : 0));
			ctx.globalAlpha = dark ? 0.94 : 0.88;
			ctx.drawImage(art, -size / 2, -size * 0.58, size, size);
			drawFace(ctx, size, pumpkin.face, flame);
			ctx.restore();
		}
		ctx.globalAlpha = 1;
		drawMist(c, ground, unit);
		quietLane(c, dark ? 0.45 : 0.9);

		// Leaves tumbling through, thick in a gust
		const leaves = dark ? ["#c8641f", "#a8452a", "#d9a04a"] : ["#b85a1e", "#9c3a22", "#c88a2e"];
		floaters(c, { n: 13, seed: 41, vx: -16, vy: 19, from: 3, to: 6.5 }, (x, y, size, turn, i) => {
			ctx.globalAlpha = 0.55;
			ctx.fillStyle = leaves[i % 3] ?? "#c8641f";
			ctx.strokeStyle = ctx.fillStyle;
			drawMaple(ctx, x, y, size, turn);
		});

		// Bats: loose loops round the moon, so one is usually crossing it
		ctx.fillStyle = dark ? "#33263d" : "#35283f";
		for (let i = 0; i < 6; i++) {
			const at = (c.reduced ? i * 1.7 + 0.4 : t * (0.5 + i * 0.06)) + i * 1.9;
			const x = moon.x + Math.cos(at) * unit * (0.12 + i * 0.014) + unit * 0.05;
			const y = moon.y + Math.sin(at * 1.7) * unit * (0.1 + i * 0.025) - unit * 0.05;
			ctx.globalAlpha = 0.92;
			drawBat(ctx, x, y, unit * (0.05 + (i % 2) * 0.018), c.reduced ? 0.5 : Math.sin(t * (9 + i) + i), Math.sin(at) * 0.25);
		}
		ctx.globalAlpha = 1;
	},
};
