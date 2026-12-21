import { cached, quietLane, createSlot, traceRoad, type RoadPoint, type Slot } from "./shared.ts";

import { glow, mod, visit } from "../life.ts";
import { hash2 } from "../math.ts";
import { drawRider, type RiderInk } from "./figures.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type AkiraState = { city: Slot };
type Block = { x: number; width: number; height: number; shape: "slab" | "step" | "wedge"; far?: boolean };

/** The city, far to near. Widths are fractions of the width, heights of the height; it climbs toward the road. */
const BLOCKS: ReadonlyArray<Block> = [
	{ x: 0.02, width: 0.14, height: 0.018, shape: "slab", far: true },
	{ x: 0.2, width: 0.11, height: 0.034, shape: "wedge", far: true },
	{ x: 0.36, width: 0.13, height: 0.05, shape: "slab", far: true },
	{ x: 0.53, width: 0.1, height: 0.088, shape: "step", far: true },
	{ x: 0.7, width: 0.12, height: 0.125, shape: "slab", far: true },
	{ x: 0.88, width: 0.16, height: 0.1, shape: "wedge", far: true },
	{ x: 0.45, width: 0.12, height: 0.034, shape: "slab" },
	{ x: 0.6, width: 0.14, height: 0.078, shape: "step" },
	{ x: 0.765, width: 0.075, height: 0.045, shape: "wedge" },
	{ x: 0.86, width: 0.17, height: 0.112, shape: "step" },
];

/** Expressway deck from the bottom edge (u = 0) to the horizon (u = 1). */
function deck(w: number, h: number, horizon: number): (u: number) => RoadPoint {
	return (u) => {
		const near = (1 - u) ** 2.1;
		return { x: w * 0.8 - w * 0.2 * near + Math.sin(u * Math.PI) * w * 0.1, y: horizon + (h - horizon) * near, half: 1.2 + w * 0.36 * near };
	};
}

/** Where something `near` (0 at the horizon, 1 under the footer) sits along the deck. */
function along(near: number): number {
	return 1 - Math.max(0, near) ** (1 / 2.1);
}

/** Headlights coming toward us on the two left lanes, slow in the distance and quick as they pass. */
function drawOncoming(c: SceneContext, road: (u: number) => RoadPoint): void {
	const { ctx, t, dark } = c;
	const light = dark ? "255,240,206" : "255,206,120";
	for (let i = 0; i < 5; i++) {
		const k = mod((c.reduced ? 2 : t) * (0.13 + (i % 2) * 0.035) + i * 0.37, 1);
		const at = road(along(k ** 3.2));
		const lane = i % 2 === 0 ? -0.62 : -0.26;
		const gap = at.half * 0.075;
		const r = 1.6 + at.half * 0.13;
		const on = Math.min(1, k * 4);
		for (const side of [-1, 1]) {
			const x = at.x + at.half * lane + side * gap;
			glow(ctx, light, x, at.y - at.half * 0.05, r, on * 0.9);
			glow(ctx, light, x, at.y + at.half * 0.16, r * 1.5, on * 0.28, 0.4);
		}
		ctx.globalAlpha = on * 0.95;
		ctx.fillStyle = dark ? "#fffaf0" : "#fff6dc";
		ctx.beginPath();
		for (const side of [-1, 1]) ctx.arc(at.x + at.half * lane + side * gap, at.y - at.half * 0.05, 0.5 + at.half * 0.018, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;
}

const RIDER_DAY: RiderInk = { tyre: "#1d2029", body: "#5a5f6c", jacket: "#2c2f38", helmet: "#ecebe8", shine: "#ffffff", tail: "#d4141f", tailRgb: "226,30,36" };
const RIDER_NIGHT: RiderInk = {
	tyre: "#050507",
	body: "#3a3d46",
	jacket: "#6b6f7c",
	helmet: "#d9d6cf",
	shine: "#ffffff",
	tail: "#ff5240",
	tailRgb: "255,90,70",
};

/** One rider going flat out up the deck, away from us: the rider, and a ribbon of tail light behind. */
function drawBike(c: SceneContext, road: (u: number) => RoadPoint): void {
	const pass = visit(c, 11, 4.2, 2);
	if (!pass) return;
	const { ctx, dark } = c;
	// Starts just above the footer and eases away, so the rider is big for most of the pass
	const k = 0.14 + pass.k * 0.9;
	const spot = (at: number): { x: number; y: number; half: number } => {
		const on = road(along((1 - Math.max(0, Math.min(1, at))) ** 1.5));
		return { x: on.x + on.half * (0.06 + 0.34 * Math.sin(at * 5 + pass.run)), y: on.y, half: on.half };
	};
	ctx.strokeStyle = dark ? "#ff5240" : "#d4141f";
	ctx.lineCap = "round";
	for (let i = 0; i < 16; i++) {
		const a = spot(k - i * 0.02);
		const b = spot(k - (i + 1) * 0.02);
		ctx.globalAlpha = (1 - i / 16) ** 1.4 * Math.min(1, (1 - pass.k) * 5);
		ctx.lineWidth = (0.8 + a.half * 0.07) * (1 - i / 20);
		ctx.beginPath();
		ctx.moveTo(a.x, a.y - a.half * 0.06);
		ctx.lineTo(b.x, b.y - b.half * 0.06);
		ctx.stroke();
	}
	ctx.lineCap = "butt";
	const head = spot(k);
	// Banking into each weave of the lane change
	const bank = -Math.cos(k * 5 + pass.run) * 0.28;
	ctx.globalAlpha = Math.min(1, (1 - pass.k) * 5);
	drawRider(c, head.x, head.y, 2 + head.half * 0.42, bank, dark ? RIDER_NIGHT : RIDER_DAY);
	ctx.globalAlpha = 1;
}

/** A patrol helicopter sweeping the rooftops with its lamp. */
function drawHelicopter(c: SceneContext, horizon: number): void {
	const pass = visit(c, 23, 14, 5);
	if (!pass) return;
	const { ctx, w, h, t, dark } = c;
	const side = pass.run % 2 === 0 ? -1 : 1;
	const x = side < 0 ? w * (1.12 - pass.k * 1.0) : w * (0.2 + pass.k * 0.95);
	const y = horizon - h * (0.128 + 0.012 * Math.sin(t * 0.7));
	const s = w * 0.036;
	const fade = Math.min(1, pass.k * 6, (1 - pass.k) * 6);
	ctx.save();
	ctx.translate(x, y);
	ctx.save();
	ctx.rotate(Math.sin(t * 0.8) * 0.4 + side * 0.15);
	const beam = ctx.createLinearGradient(0, 0, 0, h * 0.11);
	beam.addColorStop(0, dark ? "rgba(226,238,255,0.4)" : "rgba(255,226,150,0.65)");
	beam.addColorStop(1, dark ? "rgba(226,238,255,0)" : "rgba(255,226,150,0)");
	ctx.globalAlpha = fade;
	ctx.fillStyle = beam;
	ctx.beginPath();
	ctx.moveTo(-1, s * 0.2);
	ctx.lineTo(-w * 0.05, h * 0.11);
	ctx.lineTo(w * 0.05, h * 0.11);
	ctx.lineTo(1, s * 0.2);
	ctx.fill();
	ctx.restore();
	ctx.scale(side, 1);
	ctx.rotate(0.08);
	ctx.globalAlpha = fade * 0.95;
	ctx.fillStyle = dark ? "#c2c5ce" : "#33363f";
	ctx.strokeStyle = ctx.fillStyle;
	ctx.beginPath();
	ctx.ellipse(0, 0, s * 0.48, s * 0.26, 0, 0, Math.PI * 2);
	ctx.rect(-s * 1.15, -s * 0.11, s * 0.95, s * 0.1);
	ctx.rect(-s * 1.2, -s * 0.34, s * 0.12, s * 0.3);
	ctx.rect(-s * 0.04, -s * 0.42, s * 0.08, s * 0.2);
	ctx.fill();
	ctx.lineWidth = 0.9;
	ctx.globalAlpha = fade * 0.7;
	const blade = s * (0.45 + 0.6 * Math.abs(Math.sin(t * 17)));
	ctx.beginPath();
	ctx.moveTo(-blade, -s * 0.42);
	ctx.lineTo(blade, -s * 0.42);
	ctx.stroke();
	glow(ctx, "255,60,50", -s * 1.1, -s * 0.3, s * 0.5, Math.max(0, Math.sin(t * 4)) * fade);
	ctx.restore();
	ctx.globalAlpha = 1;
}

/** Windows going on and off across the near blocks. */
function drawWindows(c: SceneContext, horizon: number): void {
	const { ctx, w, h, t, dark } = c;
	ctx.fillStyle = dark ? "#ffdca0" : "#fff3cf";
	for (const [b, block] of BLOCKS.entries()) {
		const floors = Math.floor((h * block.height - h * 0.036 - 6) / 7);
		if (block.far || floors < 1) continue;
		for (let i = 0; i < 12; i++) {
			const lit = Math.sin(t * (0.22 + hash2(b, i, 2) * 0.3) + hash2(b, i, 1) * 40);
			if (lit < 0.1) continue;
			ctx.globalAlpha = Math.min(1, (lit - 0.1) * 5) * (dark ? 0.75 : 0.95);
			const floor = Math.floor(hash2(b, i, 4) * floors);
			ctx.fillRect(w * (block.x + block.width * (0.14 + hash2(b, i, 3) * 0.42)), horizon - h * block.height + h * 0.036 + floor * 7, 2.2, 1.8);
		}
	}
	ctx.globalAlpha = 1;
}

/** アキラ: a concrete expressway at dusk, red tail lights pulled into lines, headlights coming back the other way. */
export const akira: ScenePainter<AkiraState> = {
	id: "akira",
	veil: { light: "rgba(235,233,229,0.1)", dark: "rgba(18,18,20,0.1)" },
	fieldGlyphs: "、。｜-",
	kanji: "速",
	init: () => ({ city: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const horizon = h * 0.64;
		const road = deck(w, h, horizon);

		const city = cached(s.city, c, w, h, (g) => {
			// Bare ground out to the horizon, so the city stands on something
			const ground = g.createLinearGradient(0, horizon, 0, h * 0.8);
			ground.addColorStop(0, dark ? "rgba(143,146,156,0.2)" : "rgba(70,74,88,0.2)");
			ground.addColorStop(1, "rgba(110,112,124,0)");
			g.fillStyle = ground;
			g.fillRect(0, horizon, w, h * 0.16);
			for (const block of BLOCKS) {
				const x = w * block.x;
				const bw = w * block.width;
				const top = horizon - h * block.height;
				const alpha = block.far ? (dark ? 0.13 : 0.15) : dark ? 0.24 : 0.3;
				g.fillStyle = dark ? "#9da1ad" : "#3f4452";
				g.globalAlpha = alpha;
				g.beginPath();
				g.moveTo(x, horizon);
				if (block.shape === "wedge") {
					g.lineTo(x, top + bw * 0.6);
					g.lineTo(x + bw, top);
				} else if (block.shape === "step") {
					g.lineTo(x, top + h * 0.03);
					g.lineTo(x + bw * 0.25, top + h * 0.03);
					g.lineTo(x + bw * 0.25, top);
					g.lineTo(x + bw * 0.7, top);
					g.lineTo(x + bw * 0.7, top + h * 0.018);
					g.lineTo(x + bw, top + h * 0.018);
				} else {
					g.lineTo(x, top);
					g.lineTo(x + bw, top);
				}
				g.lineTo(x + bw, horizon);
				g.fill();
				if (block.far) continue;
				// Face turned from the light, floor slots, and a mast on the tall ones
				g.globalAlpha = alpha * 0.55;
				g.fillStyle = dark ? "#0c0c0e" : "#1d2029";
				g.fillRect(x + bw * 0.7, top + h * 0.03, bw * 0.3, horizon - top - h * 0.03);
				g.fillStyle = dark ? "#ecebe8" : "#f4f2ee";
				g.globalAlpha = dark ? 0.16 : 0.3;
				for (let y = top + h * 0.038; y < horizon - 5; y += 7) g.fillRect(x + bw * 0.12, y, bw * 0.48, 1.2);
				if (block.shape === "step") {
					g.globalAlpha = alpha;
					g.fillStyle = dark ? "#9da1ad" : "#3f4452";
					g.fillRect(x + bw * 0.46, top - h * 0.026, 1.2, h * 0.026);
				}
			}
			// Deck and parapets
			traceRoad(g, road);
			g.globalAlpha = dark ? 0.16 : 0.17;
			g.fillStyle = dark ? "#a3a5ad" : "#4a4c54";
			g.fill();
			g.strokeStyle = dark ? "#d9d6cf" : "#2c2e36";
			g.globalAlpha = dark ? 0.34 : 0.36;
			for (const side of [-1, 1]) {
				for (let i = 0; i < 40; i++) {
					const a = road(i / 40);
					const b = road((i + 1) / 40);
					g.lineWidth = 0.5 + a.half * 0.022;
					g.beginPath();
					g.moveTo(a.x + side * a.half, a.y);
					g.lineTo(b.x + side * b.half, b.y);
					g.stroke();
				}
			}
			// Lane dashes
			g.fillStyle = dark ? "#ecebe8" : "#f6f5f2";
			g.globalAlpha = dark ? 0.3 : 0.6;
			for (let i = 0; i < 16; i++) {
				const a = road((i / 16) ** 0.8);
				const b = road(((i + 0.45) / 16) ** 0.8);
				g.beginPath();
				g.moveTo(a.x - a.half * 0.018, a.y);
				g.lineTo(a.x + a.half * 0.018, a.y);
				g.lineTo(b.x + b.half * 0.018, b.y);
				g.lineTo(b.x - b.half * 0.018, b.y);
				g.fill();
			}
		});
		drawHelicopter(c, horizon);
		ctx.drawImage(city, 0, 0, w, h);
		drawWindows(c, horizon);
		drawOncoming(c, road);

		// Tail lights: each trail is a steady line with a brighter pulse running away from us
		ctx.strokeStyle = dark ? "#ff3b3b" : "#c1121f";
		const steps = 44;
		for (const [lane, speed, phase] of [
			[0.3, 0.42, 0],
			[0.42, 0.42, 0.02],
			[0.7, 0.31, 0.55],
		] as const) {
			const head = (t * speed + phase) % 1.35;
			for (let i = 0; i < steps; i++) {
				const u = i / steps;
				const a = road(u);
				const b = road((i + 1) / steps);
				const behind = head - u;
				const pulse = behind >= 0 && behind < 0.42 ? (1 - behind / 0.42) ** 1.5 : 0;
				ctx.globalAlpha = (dark ? 0.34 : 0.32) + pulse * (dark ? 0.6 : 0.56);
				ctx.lineWidth = 0.8 + a.half * 0.032 * (0.6 + pulse * 0.8);
				ctx.beginPath();
				ctx.moveTo(a.x + a.half * lane, a.y);
				ctx.lineTo(b.x + b.half * lane, b.y);
				ctx.stroke();
			}
		}
		ctx.globalAlpha = 1;
		drawBike(c, road);
		quietLane(c, dark ? 0.2 : 0.55);
	},
};
