import { cached, createSlot, dissolve, lean, type Slot } from "./shared.ts";
import { floaters, flutter, visit } from "../life.ts";
import { hash2, mulberry32 } from "../math.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type MatchaState = { bowl: Slot; room: Slot };

/** The round window (丸窓) behind the bowl: centre and radius as fractions of the width, and of the height for `y`. */
const WINDOW = { x: 0.8, y: 0.56, r: 0.22 } as const;

function traceWindow(ctx: CanvasRenderingContext2D, w: number, h: number): void {
	ctx.beginPath();
	ctx.arc(w * WINDOW.x, h * WINDOW.y, w * WINDOW.r, 0, Math.PI * 2);
}

/** The tea room: a round paper window with its lattice, and the tatami the bowl stands on. */
function paintRoom(g: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
	const cx = w * WINDOW.x;
	const cy = h * WINDOW.y;
	const r = w * WINDOW.r;
	traceWindow(g, w, h);
	g.fillStyle = dark ? "#2a2e20" : "#fbf8ec";
	g.globalAlpha = dark ? 0.75 : 0.85;
	g.fill();
	g.save();
	g.clip();
	g.strokeStyle = dark ? "#14160e" : "#a8987a";
	g.globalAlpha = dark ? 0.9 : 0.5;
	g.lineWidth = 1;
	g.beginPath();
	for (let i = -2; i <= 2; i++) {
		g.moveTo(cx + (i * r) / 2.5, cy - r);
		g.lineTo(cx + (i * r) / 2.5, cy + r);
	}
	for (let i = -3; i <= 3; i++) {
		g.moveTo(cx - r, cy + (i * r) / 3.5);
		g.lineTo(cx + r, cy + (i * r) / 3.5);
	}
	g.stroke();
	g.restore();
	g.strokeStyle = dark ? "#3a3424" : "#8a7a58";
	g.globalAlpha = dark ? 0.9 : 0.6;
	g.lineWidth = 3;
	traceWindow(g, w, h);
	g.stroke();
	const floor = h * 0.8;
	const mat = g.createLinearGradient(0, floor, 0, h);
	mat.addColorStop(0, dark ? "#2e3420" : "#d4d09c");
	mat.addColorStop(1, dark ? "#1a1e12" : "#c0bc88");
	g.globalAlpha = dark ? 0.85 : 0.5;
	g.fillStyle = mat;
	g.fillRect(0, floor, w, h - floor);
	g.strokeStyle = dark ? "#3a4024" : "#a8a470";
	g.lineWidth = 0.7;
	g.globalAlpha = dark ? 0.5 : 0.45;
	g.beginPath();
	for (let y = floor + 3; y < h; y += 3) {
		g.moveTo(0, y);
		g.lineTo(w, y);
	}
	g.stroke();
	g.globalAlpha = 1;
	dissolve(g, w, h, { left: [0.32, 0.58], bottom: [1, 0.92] });
}

/** Bamboo outside, its shadow thrown on the paper and moving with the wind. */
function bambooShadow(c: SceneContext): void {
	const { ctx, w, h, dark } = c;
	ctx.save();
	traceWindow(ctx, w, h);
	ctx.clip();
	ctx.fillStyle = dark ? "#0c0f08" : "#5a6a48";
	ctx.strokeStyle = ctx.fillStyle;
	ctx.globalAlpha = dark ? 0.55 : 0.28;
	const top = WINDOW.y * h - WINDOW.r * w;
	const bottom = WINDOW.y * h + WINDOW.r * w;
	for (const [i, stalk] of [0.7, 0.9].entries()) {
		const sway = lean(c, i * 1.3, 0.6) * w * 0.012;
		const x = w * stalk;
		ctx.lineWidth = w * 0.018;
		ctx.beginPath();
		ctx.moveTo(x, bottom);
		ctx.quadraticCurveTo(x + sway * 0.5, (top + bottom) / 2, x + sway, top);
		ctx.stroke();
		for (let n = 0; n < 7; n++) {
			const y = top + (bottom - top) * (0.08 + n * 0.12);
			const side = n % 2 ? 1 : -1;
			const flick = lean(c, i * 1.3 + n * 0.4, 0.9) * 0.18;
			ctx.beginPath();
			ctx.ellipse(x + sway * (1 - n / 8) + side * w * 0.05, y + h * 0.006, w * 0.055, h * 0.0035, side * (0.35 + flick), 0, Math.PI * 2);
			ctx.fill();
		}
	}
	ctx.restore();
	ctx.globalAlpha = 1;
}

function paintBowl(ctx: CanvasRenderingContext2D, bw: number, dark: boolean): void {
	const rng = mulberry32(41);
	const cx = bw / 2;
	const rx = bw * 0.47;
	const ry = bw * 0.1;
	const rim = bw * 0.14;
	const foot = bw * 0.68;
	const clay = dark ? "#7a5a42" : "#6b4a34";
	const shade = dark ? "#3c2b20" : "#452e20";
	const glaze = dark ? "#a98a66" : "#9a7852";

	const body = (): void => {
		ctx.beginPath();
		ctx.moveTo(cx - rx, rim);
		ctx.bezierCurveTo(cx - rx * 0.98, bw * 0.48, cx - rx * 0.66, foot - bw * 0.02, cx - rx * 0.4, foot);
		ctx.lineTo(cx + rx * 0.4, foot);
		ctx.bezierCurveTo(cx + rx * 0.66, foot - bw * 0.02, cx + rx * 0.98, bw * 0.48, cx + rx, rim);
		ctx.closePath();
	};

	ctx.fillStyle = shade;
	ctx.fillRect(cx - rx * 0.33, foot - 1, rx * 0.66, bw * 0.045);
	ctx.fillStyle = clay;
	body();
	ctx.fill();
	ctx.save();
	body();
	ctx.clip();
	// Glaze: a lighter coat that runs to uneven drips
	ctx.fillStyle = glaze;
	ctx.globalAlpha = 0.6;
	ctx.beginPath();
	ctx.moveTo(0, 0);
	for (let x = 0; x <= bw; x += 4) ctx.lineTo(x, bw * (0.37 + 0.035 * Math.sin(x / 9) + 0.045 * Math.sin(x / 23 + 1)));
	ctx.lineTo(bw, 0);
	ctx.fill();
	// Throwing rings
	ctx.strokeStyle = shade;
	ctx.lineWidth = 0.7;
	ctx.globalAlpha = 0.3;
	for (let i = 1; i < 6; i++) {
		ctx.beginPath();
		ctx.ellipse(cx, rim + i * bw * 0.085, rx, ry, 0, 0, Math.PI);
		ctx.stroke();
	}
	// Shade side, right of the light
	const side = ctx.createLinearGradient(cx - rx * 0.1, 0, cx + rx, 0);
	side.addColorStop(0, "rgba(20,12,6,0)");
	side.addColorStop(1, dark ? "rgba(8,5,2,0.7)" : "rgba(30,18,8,0.5)");
	ctx.globalAlpha = 1;
	ctx.fillStyle = side;
	ctx.fillRect(0, 0, bw, bw);
	ctx.restore();

	// Mouth, then the tea a little below it
	ctx.fillStyle = shade;
	ctx.beginPath();
	ctx.ellipse(cx, rim, rx, ry, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.save();
	ctx.beginPath();
	ctx.ellipse(cx, rim, rx * 0.95, ry * 0.9, 0, 0, Math.PI * 2);
	ctx.clip();
	ctx.fillStyle = dark ? "#8fb04f" : "#7d9c3a";
	ctx.beginPath();
	ctx.ellipse(cx, rim + ry * 0.32, rx * 0.91, ry * 0.86, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = dark ? "#cfe39a" : "#cbdc94";
	for (let i = 0; i < 90; i++) {
		const a = rng() * Math.PI * 2;
		const d = Math.sqrt(rng()) * 0.84;
		ctx.globalAlpha = 0.25 + rng() * 0.5;
		ctx.beginPath();
		ctx.arc(cx + Math.cos(a) * rx * d, rim + ry * 0.32 + Math.sin(a) * ry * d * 0.9, 0.4 + rng() * 1.1, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.restore();
	ctx.strokeStyle = glaze;
	ctx.lineWidth = 1.4;
	ctx.beginPath();
	ctx.ellipse(cx, rim, rx, ry, 0, 0, Math.PI * 2);
	ctx.stroke();
}

function teaLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, turn: number, squash: number, fill: string): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.scale(1, squash);
	ctx.rotate(turn);
	ctx.fillStyle = fill;
	ctx.beginPath();
	ctx.moveTo(-size, 0);
	ctx.quadraticCurveTo(0, -size * 0.62, size, 0);
	ctx.quadraticCurveTo(0, size * 0.62, -size, 0);
	ctx.fill();
	ctx.strokeStyle = "rgba(30,44,12,0.45)";
	ctx.lineWidth = 0.6;
	ctx.beginPath();
	ctx.moveTo(-size * 1.15, 0);
	ctx.lineTo(size * 0.8, 0);
	ctx.stroke();
	ctx.restore();
}

/** A leaf comes down, lands on the tea, and turns there while the rings spread. `y` is the surface of the tea. */
function dropLeaf(c: SceneContext, x: number, y: number, rx: number, ry: number): void {
	const pass = visit(c, 17, 14, 1.5);
	if (!pass) return;
	const { ctx, w, h, t, dark } = c;
	const age = pass.k * 14;
	const FALL = 4.2;
	const spot = x + (hash2(pass.run, 1, 6) - 0.5) * rx * 0.9;
	const fill = dark ? "#b9d26a" : "#5f8a2c";
	ctx.save();
	if (age < FALL) {
		const k = age / FALL;
		const sway = Math.sin(age * 2.4) * (1 - k) * w * 0.12;
		ctx.globalAlpha = Math.min(1, k * 5) * 0.95;
		teaLeaf(ctx, spot + sway, y - (1 - k) * h * 0.25, w * 0.026, Math.cos(age * 2.4) * 0.7, 0.8, fill);
	} else {
		const wet = age - FALL;
		ctx.beginPath();
		ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
		ctx.clip();
		ctx.strokeStyle = dark ? "#e4f2b8" : "#eef6cc";
		ctx.lineWidth = 1.1;
		for (let i = 0; i < 4; i++) {
			const k = (wet - i * 0.45) / 2.6;
			if (k <= 0 || k >= 1) continue;
			ctx.globalAlpha = (1 - k) * 0.9;
			ctx.beginPath();
			ctx.ellipse(spot, y, k * rx * 0.8, k * ry * 0.85, 0, 0, Math.PI * 2);
			ctx.stroke();
		}
		ctx.globalAlpha = Math.min(1, (14 - age) / 1.6) * 0.95;
		teaLeaf(ctx, spot + Math.sin(wet * 0.5) * rx * 0.14, y + Math.sin(t * 2) * 0.5, w * 0.026, wet * 0.28, 0.42, fill);
	}
	ctx.restore();
}

/** 抹茶: a thrown tea bowl, fresh foam, steam climbing behind the nav, and leaves coming down into the tea. */
export const matcha: ScenePainter<MatchaState> = {
	id: "matcha",
	veil: { light: "rgba(238,238,226,0.1)", dark: "rgba(19,23,15,0.1)" },
	fieldGlyphs: "、。・ゝ",
	kanji: "茶",
	init: () => ({ bowl: createSlot(), room: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const bw = Math.min(w * 0.54, h * 0.24);
		const cx = w * 0.79;
		const top = h * 0.715;

		ctx.drawImage(
			cached(s.room, c, w, h, (g) => paintRoom(g, w, h, dark)),
			0,
			0,
			w,
			h,
		);
		bambooShadow(c);

		// Steam: each strand is one tapered ribbon, widening and thinning out as it climbs
		const lift = h * 0.36;
		const source = top + bw * 0.14;
		const steam = ctx.createLinearGradient(0, source, 0, source - lift);
		const vapour = dark ? "223,230,207" : "92,107,63";
		steam.addColorStop(0, `rgba(${vapour},0)`);
		steam.addColorStop(0.2, `rgba(${vapour},${dark ? 0.26 : 0.22})`);
		steam.addColorStop(1, `rgba(${vapour},0)`);
		ctx.fillStyle = steam;
		for (let strand = 0; strand < 4; strand++) {
			const phase = strand * 1.9;
			const start = cx + (strand - 1.5) * bw * 0.17;
			const climb = lift * (0.74 + strand * 0.085);
			const at = (k: number): number =>
				start + Math.sin(k * 5.2 - t * 1.25 + phase) * (1.5 + k * 16) + Math.sin(k * 2.1 - t * 0.7 + phase) * k * 13 + c.gust * k ** 1.6 * w * 0.3;
			// The ribbon turns as it rises, so its width breathes instead of growing evenly
			const half = (k: number): number => (1.2 + k * 10) * (0.55 + 0.45 * Math.sin(k * 7 - t * 1.1 + phase * 2));
			ctx.beginPath();
			for (let i = 0; i <= 30; i++) ctx.lineTo(at(i / 30) - half(i / 30), source - climb * (i / 30));
			for (let i = 30; i >= 0; i--) ctx.lineTo(at(i / 30) + half(i / 30), source - climb * (i / 30));
			ctx.fill();
		}

		// Cast shadow, away from the light
		ctx.globalAlpha = dark ? 0.4 : 0.16;
		ctx.fillStyle = dark ? "#050702" : "#2c2a18";
		ctx.beginPath();
		ctx.ellipse(cx + bw * 0.12, top + bw * 0.725, bw * 0.42, bw * 0.045, 0, 0, Math.PI * 2);
		ctx.fill();

		const bowl = cached(s.bowl, c, bw, bw * 0.75, (g) => paintBowl(g, bw, dark));
		ctx.globalAlpha = dark ? 0.72 : 0.64;
		ctx.drawImage(bowl, cx - bw / 2, top, bw, bw * 0.75);

		// Foam turning slowly with the light on it, then whatever the wind brings
		const tea = { y: top + bw * 0.172, rx: bw * 0.425, ry: bw * 0.084 };
		ctx.fillStyle = dark ? "#eaf7c4" : "#f2f9d6";
		for (let i = 0; i < 16; i++) {
			const a = hash2(i, 1, 14) * Math.PI * 2 + (c.reduced ? 0 : t * 0.16);
			const d = 0.2 + Math.sqrt(hash2(i, 2, 14)) * 0.68;
			ctx.globalAlpha = 0.3 + 0.6 * Math.max(0, Math.sin(t * 1.6 + i * 1.9));
			ctx.beginPath();
			ctx.arc(cx + Math.cos(a) * tea.rx * d, tea.y + Math.sin(a) * tea.ry * d, 0.7 + hash2(i, 3, 14) * 0.8, 0, Math.PI * 2);
			ctx.fill();
		}
		dropLeaf(c, cx, tea.y, tea.rx, tea.ry);
		const greens = dark ? ["#9dbb58", "#7f9c46", "#c3d884"] : ["#6b8f35", "#4f7026", "#8fb050"];
		floaters(c, { n: 9, seed: 28, vx: -11, vy: 13, from: w * 0.014, to: w * 0.024 }, (x, y, size, turn, i) => {
			ctx.globalAlpha = 0.5;
			teaLeaf(ctx, x, y, size, turn, 0.5 + 0.5 * Math.abs(Math.cos(turn * 1.3)), greens[i % 3] ?? "#6b8f35");
		});
		ctx.globalAlpha = dark ? 0.85 : 0.9;
		flutter(c, w * 0.72, h * 0.645, w * 0.2, w * 0.036, 5.3, dark ? "#f0edd2" : "#fffdf0", dark ? "#9dbb58" : "#6b8f35");
		ctx.globalAlpha = 1;
	},
};
