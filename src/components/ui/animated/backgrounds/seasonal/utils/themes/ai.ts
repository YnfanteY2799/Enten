import { cached, createSlot, dissolve, fillRidge, grass, lean, wobble, type Slot } from "./shared.ts";
import { dragonfly, flutter, visit } from "../life.ts";

import type { ScenePainter, SceneContext } from "../types.ts";

type Pattern = "plain" | "stripe" | "ring" | "wave";
type AiState = { land: Slot };
type Cloth = { x: number; length: number; phase: number; dye: number; pattern: Pattern };

/** Dye depths, one dip to many: 浅葱, 縹, 藍, 紺. */
const DYES = { light: ["#5f9aa8", "#3f6f9c", "#2f5288", "#1f3564"], dark: ["#6fb6c2", "#6d95cf", "#4a6fb4", "#34508c"] };

const CLOTHS: ReadonlyArray<Cloth> = [
	{ x: 0.48, length: 0.2, phase: 0.2, dye: 0, pattern: "stripe" },
	{ x: 0.6, length: 0.31, phase: 0.9, dye: 2, pattern: "ring" },
	{ x: 0.72, length: 0.25, phase: 1.7, dye: 1, pattern: "plain" },
	{ x: 0.84, length: 0.34, phase: 2.3, dye: 3, pattern: "wave" },
	{ x: 0.96, length: 0.28, phase: 3.1, dye: 0, pattern: "stripe" },
];

function drawCloth(c: SceneContext, cloth: Cloth, poleY: number): void {
	const { ctx, w, h, dark } = c;
	const cw = w * 0.112;
	const len = h * cloth.length;
	const left = w * cloth.x;
	const swing = lean(c, cloth.phase, 0.85) * w * 0.04;
	const curl = lean(c, cloth.phase + 1.4, 1.5) * w * 0.017;
	// Sideways offset at depth v: pinned at the pole, free at the hem
	const at = (v: number): number => swing * v * v + curl * Math.sin(v * Math.PI * 1.5);
	const steps = 14;

	ctx.beginPath();
	for (let i = 0; i <= steps; i++) ctx.lineTo(left + at(i / steps), poleY + (len * i) / steps);
	for (let i = steps; i >= 0; i--) ctx.lineTo(left + cw + at(i / steps), poleY + (len * i) / steps);
	ctx.closePath();
	ctx.save();
	ctx.globalAlpha = dark ? 0.5 : 0.46;
	ctx.fillStyle = (dark ? DYES.dark : DYES.light)[cloth.dye] ?? "#2f5288";
	ctx.fill();
	ctx.clip();

	// One soft fold, always on the side turned from the light
	ctx.globalAlpha = dark ? 0.2 : 0.14;
	ctx.fillStyle = dark ? "#060a12" : "#0f1c38";
	ctx.beginPath();
	for (let i = 0; i <= steps; i++) ctx.lineTo(left + cw * 0.7 + at(i / steps) * 1.25, poleY + (len * i) / steps);
	ctx.lineTo(left + cw * 2, poleY + len);
	ctx.lineTo(left + cw * 2, poleY);
	ctx.fill();

	// Resist-dyed marks stay the colour of undyed cotton
	ctx.globalAlpha = dark ? 0.42 : 0.62;
	ctx.strokeStyle = dark ? "#dce6f4" : "#f4f6f9";
	ctx.lineWidth = 1;
	if (cloth.pattern === "stripe") {
		for (let v = 0.12; v < 0.98; v += 0.11) {
			const y = poleY + len * v;
			ctx.beginPath();
			ctx.moveTo(left + at(v), y);
			ctx.lineTo(left + cw + at(v), y);
			ctx.moveTo(left + at(v), y + 3);
			ctx.lineTo(left + cw + at(v), y + 3);
			ctx.stroke();
		}
	} else if (cloth.pattern === "ring") {
		for (let i = 0; i < 6; i++) {
			const v = 0.14 + i * 0.145;
			for (const r of [0.14, 0.28]) {
				ctx.beginPath();
				ctx.ellipse(left + cw * (i % 2 ? 0.66 : 0.34) + at(v), poleY + len * v, cw * r, cw * r * 1.1, 0, 0, Math.PI * 2);
				ctx.stroke();
			}
		}
	} else if (cloth.pattern === "wave") {
		const r = cw * 0.25;
		for (let row = 0; row * r * 0.9 < len * 0.44; row++) {
			const y = poleY + len - row * r * 0.9;
			const v = (y - poleY) / len;
			for (let i = -1; i < 4; i++) {
				const x = left + i * r * 2 + (row % 2 ? r : 0) + at(v);
				for (const k of [1, 0.55]) {
					ctx.beginPath();
					ctx.arc(x, y, r * k, Math.PI, Math.PI * 2);
					ctx.stroke();
				}
			}
		}
	}
	ctx.restore();
}

/** A swallow from above: swept wings, long forked tail, banking with the turn. */
function drawSwallow(c: SceneContext, x: number, y: number, s: number, angle: number, flap: number): void {
	const { ctx, dark } = c;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	ctx.globalAlpha = 0.9;
	ctx.fillStyle = dark ? "#c6d6f2" : "#14264a";
	ctx.beginPath();
	ctx.ellipse(0, 0, s * 0.42, s * 0.13, 0, 0, Math.PI * 2);
	ctx.moveTo(-s * 0.3, -s * 0.09);
	ctx.lineTo(-s * 1.08, -s * 0.24);
	ctx.lineTo(-s * 0.56, 0);
	ctx.lineTo(-s * 1.08, s * 0.24);
	ctx.lineTo(-s * 0.3, s * 0.09);
	for (const side of [-1, 1]) {
		const tip = side * s * (0.94 - Math.abs(flap) * 0.34);
		ctx.moveTo(s * 0.22, side * s * 0.06);
		ctx.quadraticCurveTo(s * 0.2, tip * 0.6, -s * 0.5, tip);
		ctx.quadraticCurveTo(-s * 0.1, tip * 0.4, -s * 0.2, side * s * 0.06);
	}
	ctx.fill();
	ctx.fillStyle = dark ? "#e07a5c" : "#b8492e";
	ctx.beginPath();
	ctx.arc(s * 0.33, 0, s * 0.085, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

/** A swallow on its round, threading between the cloths. */
function swoop(c: SceneContext, i: number): void {
	const { w, h, t } = c;
	const at = (k: number): { x: number; y: number } => ({
		x: w * (0.82 + 0.26 * Math.sin(k + i * 2.2)),
		y: h * (0.655 + i * 0.03 + 0.1 * Math.sin(k * 2 + 0.7 + i) + 0.03 * Math.sin(k * 3.1)),
	});
	const k = t * (1.05 + i * 0.14);
	const now = at(k);
	const next = at(k + 0.04);
	const beat = Math.sin(t * 15 + i) * Math.max(0, Math.sin(t * 2.1 + i * 2));
	drawSwallow(c, now.x, now.y, w * 0.052, Math.atan2(next.y - now.y, next.x - now.x), beat);
}

/** Dye still dripping from the hems. */
function drawDrips(c: SceneContext, poleY: number): void {
	const { ctx, w, h, dark } = c;
	for (const [i, cloth] of CLOTHS.entries()) {
		const drop = visit(c, 4.6 + i * 0.7, 1.5, 1 + i * 0.9);
		if (!drop) continue;
		const x = w * (cloth.x + 0.035 + (drop.run % 3) * 0.02) + lean(c, cloth.phase, 0.85) * w * 0.04;
		// Gathers at the hem, then lets go
		const fall = Math.max(0, drop.k - 0.3) / 0.7;
		ctx.globalAlpha = (1 - fall) * 0.9;
		ctx.fillStyle = (dark ? DYES.dark : DYES.light)[cloth.dye] ?? "#2f5288";
		ctx.beginPath();
		ctx.ellipse(x, poleY + h * cloth.length + fall ** 2 * h * 0.13, 1.5 * Math.min(1, drop.k / 0.3), 2 + fall * 2, 0, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;
}

/** The dye works behind the pole: far hills, the low roofs of the sheds, and the grassy bank the poles stand on. */
function paintLand(g: CanvasRenderingContext2D, w: number, h: number, dark: boolean, ground: (x: number) => number): void {
	const far = wobble(3, h * 0.014);
	const ridge = (x: number): number => h * 0.66 + far(x) - (x / w) * h * 0.03;
	fillRidge(g, w, h, dark ? "#1c2a44" : "#9fb0c8", dark ? 0.65 : 0.4, ridge);
	g.fillStyle = dark ? "#121c30" : "#6f82a0";
	g.globalAlpha = dark ? 0.85 : 0.45;
	for (let i = 0; i < 4; i++) {
		const x = w * (0.56 + i * 0.12);
		const y = ridge(x) + h * 0.012;
		const half = w * (0.05 + (i % 2) * 0.012);
		const tall = h * 0.016;
		g.beginPath();
		g.moveTo(x - half * 1.15, y - tall * 0.55);
		g.lineTo(x - half * 0.7, y - tall * 1.3);
		g.lineTo(x + half * 0.7, y - tall * 1.3);
		g.lineTo(x + half * 1.15, y - tall * 0.55);
		g.lineTo(x + half * 0.9, y - tall * 0.55);
		g.lineTo(x + half * 0.9, y);
		g.lineTo(x - half * 0.9, y);
		g.lineTo(x - half * 0.9, y - tall * 0.55);
		g.fill();
	}
	g.globalAlpha = 1;
	fillRidge(g, w, h, dark ? "#121a26" : "#9aa890", dark ? 0.9 : 0.35, ground);
	dissolve(g, w, h, { left: [0.3, 0.55], bottom: [1, 0.93] });
}

/** 藍: lengths of indigo cloth drying on a bamboo pole at the dye works, from one dip to many, with swallows flying between them. */
export const ai: ScenePainter<AiState> = {
	id: "ai",
	veil: { light: "rgba(232,236,242,0.1)", dark: "rgba(16,21,30,0.1)" },
	fieldGlyphs: "、。・ヽ",
	kanji: "藍",
	init: () => ({ land: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, dark } = c;
		const poleY = h * 0.515;
		const swell = wobble(8, 2.5);
		const ground = (x: number): number => h * 0.905 + swell(x);
		ctx.drawImage(
			cached(s.land, c, w, h, (g) => paintLand(g, w, h, dark, ground)),
			0,
			0,
			w,
			h,
		);
		swoop(c, 0);
		for (const [i, cloth] of CLOTHS.entries()) {
			drawCloth(c, cloth, poleY);
			if (i === 2) swoop(c, 1);
		}
		drawDrips(c, poleY);
		grass(c, { ridge: ground, x0: 0.45, x1: 1.02, n: 22, tall: h * 0.02, color: dark ? "#2a4a5a" : "#5a7a68", alpha: dark ? 0.8 : 0.6, seed: 4 });
		dragonfly(c, { x: w * 0.7, y: h * 0.875, reach: w * 0.12, s: w * 0.045, seed: 5, body: dark ? "#6fb6c2" : "#1f3564", wing: dark ? "#dce6f4" : "#ffffff" });
		flutter(c, w * 0.75, h * 0.83, w * 0.14, w * 0.03, 2.4, dark ? "#8fb0ea" : "#4a78b8", dark ? "#dce6f4" : "#1f3564");
		ctx.globalAlpha = dark ? 0.5 : 0.55;
		ctx.strokeStyle = dark ? "#a9b6c8" : "#5d6a7c";
		ctx.lineCap = "round";
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.moveTo(w * 0.44, poleY);
		ctx.lineTo(w + 8, poleY);
		ctx.stroke();
		// Bamboo nodes
		ctx.lineWidth = 4.4;
		for (const x of [0.465, 0.655, 0.9]) {
			ctx.beginPath();
			ctx.moveTo(w * x, poleY);
			ctx.lineTo(w * x + 0.6, poleY);
			ctx.stroke();
		}
		ctx.lineCap = "butt";
		ctx.globalAlpha = 1;
	},
};
