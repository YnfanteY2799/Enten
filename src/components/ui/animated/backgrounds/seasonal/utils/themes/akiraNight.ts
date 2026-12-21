import { cached, quietLane, createSlot, type Slot } from "./shared.ts";
import { floaters, glow, mod, visit } from "../life.ts";
import { mulberry32 } from "../math.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type AkiraNightState = { far: Slot; near: Slot };
type Tower = { x: number; top: number; width: number; slit?: "red" | "cyan" };

/** Fractions of the layer. The gap near 0.7 is the canyon the searchlights climb out of. */
const FAR: ReadonlyArray<Tower> = [
	{ x: 0.04, top: 0.73, width: 0.12 },
	{ x: 0.19, top: 0.69, width: 0.1 },
	{ x: 0.34, top: 0.66, width: 0.13 },
	{ x: 0.5, top: 0.6, width: 0.1 },
	{ x: 0.62, top: 0.645, width: 0.12 },
	{ x: 0.76, top: 0.57, width: 0.09 },
];
const NEAR: ReadonlyArray<Tower> = [
	{ x: -0.04, top: 0.81, width: 0.18 },
	{ x: 0.17, top: 0.79, width: 0.15 },
	{ x: 0.45, top: 0.715, width: 0.17, slit: "cyan" },
	{ x: 0.82, top: 0.535, width: 0.24, slit: "red" },
];
const BEACONS = [
	{ x: 0.943, y: 0.505, phase: 0 },
	{ x: 0.55, y: 0.585, phase: 2.2 },
	{ x: 0.805, y: 0.555, phase: 4 },
] as const;

function paintTowers(ctx: CanvasRenderingContext2D, w: number, h: number, dark: boolean, towers: ReadonlyArray<Tower>, near: boolean): void {
	const rng = mulberry32(near ? 5 : 3);
	const body = near ? (dark ? "#1d1a2e" : "#4a4660") : dark ? "#2b2742" : "#77728f";
	const bodyAlpha = near ? (dark ? 0.95 : 0.4) : dark ? 0.75 : 0.26;
	const lights = dark ? ["#3ee6f0", "#ffd7b0", "#ff6f80"] : ["#e9fbfd", "#fff6e6", "#ffe3e6"];
	for (const tower of towers) {
		const x = w * tower.x;
		const top = h * tower.top;
		const tw = w * tower.width;
		ctx.globalAlpha = bodyAlpha;
		ctx.fillStyle = body;
		// Stepped crown, then the slab
		ctx.fillRect(x + tw * 0.2, top - h * 0.013, tw * 0.5, h * 0.013);
		ctx.fillRect(x, top, tw, h - top);
		if (near) ctx.fillRect(x + tw * 0.5, top - h * 0.03, 1.2, h * 0.017);
		ctx.globalAlpha = dark ? 0.35 : 0.12;
		ctx.fillStyle = dark ? "#07060d" : "#1d1a30";
		ctx.fillRect(x + tw * 0.72, top, tw * 0.28, h - top);

		const gapX = near ? 4.4 : 3.4;
		const gapY = near ? 6 : 4.6;
		for (let wy = top + 5; wy < h * 0.9; wy += gapY) {
			// Whole floors go dark together, as offices do
			// and the side under the labels stays mostly dark
			const floor = (rng() < 0.45 ? 0.08 : 0.5) * (tower.x < 0.4 ? 0.35 : 1);
			for (let wx = x + 3; wx < x + tw - 3; wx += gapX) {
				if (rng() > floor) continue;
				ctx.globalAlpha = (near ? 0.75 : 0.45) * (0.4 + rng() * 0.6);
				ctx.fillStyle = lights[rng() < 0.6 ? 1 : rng() < 0.7 ? 0 : 2] ?? "#ffd7b0";
				ctx.fillRect(wx, wy, near ? 1.9 : 1.3, near ? 1.5 : 1.1);
			}
		}
		if (tower.slit) {
			ctx.globalAlpha = dark ? 0.85 : 0.6;
			ctx.fillStyle = tower.slit === "red" ? (dark ? "#ff2e4d" : "#c8102e") : dark ? "#3ee6f0" : "#006d77";
			ctx.fillRect(x + tw * (tower.slit === "red" ? 0.12 : 0.8), top + h * 0.022, 2.2, h * 0.085);
		}
	}
}

/** Lanes of traffic in the air between the two rows of towers. `pace` is px a second, negative for leftward. */
const LANES = [
	{ y: 0.6, pace: -24, n: 5, size: 1.3, warm: true },
	{ y: 0.655, pace: 33, n: 5, size: 1.7, warm: false },
	{ y: 0.72, pace: -46, n: 4, size: 2.1, warm: true },
] as const;

function drawTraffic(c: SceneContext): void {
	const { ctx, w, h, t, dark } = c;
	ctx.lineCap = "round";
	for (const [l, lane] of LANES.entries()) {
		const rgb = lane.warm ? (dark ? "255,110,96" : "204,22,44") : dark ? "176,240,255" : "0,120,140";
		ctx.strokeStyle = `rgb(${rgb})`;
		for (let i = 0; i < lane.n; i++) {
			const x = mod((i / lane.n) * (w + 60) + ((i * 37 + l * 11) % 23) + t * lane.pace, w + 60) - 30;
			const y = h * lane.y + Math.sin(t * 0.9 + i * 2) * 2 - (x / w) * h * 0.012 * Math.sign(lane.pace);
			ctx.globalAlpha = 0.55;
			ctx.lineWidth = lane.size * 0.6;
			ctx.beginPath();
			ctx.moveTo(x, y);
			ctx.lineTo(x - Math.sign(lane.pace) * lane.size * 6.5, y);
			ctx.stroke();
			glow(ctx, rgb, x, y, lane.size * 3, 0.95);
		}
	}
	ctx.lineCap = "butt";
	ctx.globalAlpha = 1;
}

/** One craft passing close in front, lit from below. */
function drawCraft(c: SceneContext): void {
	const pass = visit(c, 14, 5.5, 3);
	if (!pass) return;
	const { ctx, w, h, t, dark } = c;
	const side = pass.run % 2 === 0 ? -1 : 1;
	const s = w * 0.06;
	const x = side < 0 ? w * (1.2 - pass.k * 1.45) : w * (-0.2 + pass.k * 1.45);
	const y = h * (0.64 + (pass.run % 3) * 0.03) + Math.sin(pass.k * 5) * h * 0.016;
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(side, 1);
	ctx.rotate(0.05 + Math.sin(t * 1.4) * 0.03);
	glow(ctx, dark ? "62,230,240" : "0,140,150", 0, s * 0.5, s * 1.5, 0.6, 0.45);
	ctx.fillStyle = dark ? "#0d0b16" : "#2c2940";
	ctx.beginPath();
	ctx.moveTo(-s * 0.95, s * 0.06);
	ctx.quadraticCurveTo(-s * 0.7, -s * 0.22, -s * 0.2, -s * 0.28);
	ctx.quadraticCurveTo(s * 0.4, -s * 0.34, s * 0.98, s * 0.06);
	ctx.quadraticCurveTo(0, s * 0.3, -s * 0.95, s * 0.06);
	ctx.fill();
	ctx.fillStyle = dark ? "#9ff4fa" : "#c9f6fa";
	ctx.globalAlpha = 0.85;
	ctx.beginPath();
	ctx.moveTo(s * 0.1, -s * 0.24);
	ctx.quadraticCurveTo(s * 0.42, -s * 0.2, s * 0.62, -s * 0.06);
	ctx.lineTo(s * 0.14, -s * 0.08);
	ctx.fill();
	glow(ctx, "255,250,235", s * 0.96, s * 0.05, s * 0.5, 0.95);
	glow(ctx, "255,50,70", -s * 0.95, s * 0.04, s * 0.45, 0.95);
	ctx.restore();
}

/** 夜アキラ: Neo-Tokyo from street level, searchlights working through red smog and traffic threading the towers. */
export const akiraNight: ScenePainter<AkiraNightState> = {
	id: "akira-night",
	veil: { light: "rgba(233,231,239,0.09)", dark: "rgba(11,10,18,0.1)" },
	fieldGlyphs: "、。｜ネ",
	kanji: "都",
	init: () => ({ far: createSlot(), near: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const smog = ctx.createLinearGradient(0, h * 0.46, 0, h * 0.9);
		smog.addColorStop(0, "rgba(200,30,60,0)");
		smog.addColorStop(1, dark ? "rgba(214,36,66,0.26)" : "rgba(200,16,46,0.13)");
		ctx.fillStyle = smog;
		ctx.fillRect(0, h * 0.46, w, h * 0.54);

		// Two searchlights, out of phase
		const len = h * 0.42;
		const beam = ctx.createLinearGradient(0, 0, 0, -len);
		// Dark at the root, so the lamp stays hidden behind the towers
		beam.addColorStop(0.18, dark ? "rgba(214,240,246,0)" : "rgba(30,60,84,0)");
		beam.addColorStop(0.36, dark ? "rgba(214,240,246,0.3)" : "rgba(30,60,84,0.17)");
		beam.addColorStop(1, dark ? "rgba(214,240,246,0)" : "rgba(30,60,84,0)");
		for (const [origin, centre, reach, speed, phase] of [
			[0.7, -0.16, 0.36, 0.42, 0],
			[0.74, 0.14, 0.3, 0.31, 2.1],
		] as const) {
			ctx.save();
			ctx.translate(w * origin, h * 0.8);
			ctx.rotate(centre + Math.sin(t * speed + phase) * reach);
			ctx.fillStyle = beam;
			ctx.beginPath();
			ctx.moveTo(-1.5, 0);
			ctx.lineTo(-w * 0.055, -len);
			ctx.lineTo(w * 0.055, -len);
			ctx.lineTo(1.5, 0);
			ctx.fill();
			ctx.restore();
		}

		const far = cached(s.far, c, w, h, (g) => paintTowers(g, w, h, dark, FAR, false));
		const near = cached(s.near, c, w, h, (g) => paintTowers(g, w, h, dark, NEAR, true));
		ctx.drawImage(far, 0, 0, w, h);
		drawTraffic(c);
		// Smog between the two depths
		ctx.globalAlpha = 0.6;
		ctx.fillStyle = smog;
		ctx.fillRect(0, h * 0.46, w, h * 0.54);
		ctx.globalAlpha = 1;
		ctx.drawImage(near, 0, 0, w, h);

		// The signs: a charge runs up each one, and now and then one drops out for a moment
		for (const [i, tower] of NEAR.filter((one) => one.slit).entries()) {
			const red = tower.slit === "red";
			const x = w * (tower.x + tower.width * (red ? 0.12 : 0.8));
			const top = h * (tower.top + 0.022);
			const long = h * 0.085;
			const out = visit(c, 8 + i * 3, 0.7, 4 + i * 2);
			const on = out && (out.k < 0.35 || out.k > 0.7) ? 0.15 : 1;
			glow(ctx, red ? (dark ? "255,46,77" : "200,16,46") : dark ? "62,230,240" : "0,109,119", x + 1, top + long / 2, w * 0.1, 0.42 * on, 2.4);
			ctx.fillStyle = "#ffffff";
			ctx.globalAlpha = 0.9 * on;
			const run = c.reduced ? 0.5 : mod(1 - t * 0.45 - i * 0.4, 1);
			ctx.fillRect(x, top + run * long * 0.86, 2.2, long * 0.14);
		}
		// Sparks on the updraft
		floaters(c, { n: 16, seed: 52, vx: 5, vy: -17, from: 0.7, to: 1.7 }, (x, y, size, _, i) => {
			if (y < h * 0.5) return;
			glow(
				ctx,
				i % 4 === 0 ? "255,196,120" : dark ? "255,84,84" : "200,30,50",
				x,
				y,
				size * 2.6,
				(0.35 + 0.65 * Math.max(0, Math.sin(t * 3 + i * 2))) * Math.min(1, (y / h - 0.5) * 9),
			);
		});

		ctx.fillStyle = dark ? "#ff2e4d" : "#c8102e";
		for (const beacon of BEACONS) {
			const lit = Math.max(0, Math.sin(t * 2 + beacon.phase));
			glow(ctx, dark ? "255,46,77" : "200,16,46", w * beacon.x, h * beacon.y, 7, lit * 0.9);
			ctx.globalAlpha = 0.2 + 0.7 * lit;
			ctx.beginPath();
			ctx.arc(w * beacon.x, h * beacon.y, 1.5, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.globalAlpha = 1;
		drawCraft(c);
		quietLane(c, dark ? 0.4 : 0.85);
	},
};
