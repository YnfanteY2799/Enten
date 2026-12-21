import { drawRecord, drawToneArm, risingNotes, SAX_KEYS, traceBell, traceSax, type RecordInk } from "./sound.ts";
import { cached, createSlot, dissolve, type Slot } from "./shared.ts";
import { glow, wander } from "../life.ts";

import type { SceneContext, ScenePainter } from "../types.ts";

type JazzState = { record: Slot; counter: Slot };

/** The house sax on its stand, its keys going down as if someone were still playing. */
function drawSaxOnStand(c: SceneContext, x: number, y: number, s: number): void {
	const { ctx, t, dark } = c;
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(0.1 + Math.sin(t * 1.6) * 0.035);
	ctx.scale(s, s);
	traceSax(ctx);
	const brass = ctx.createLinearGradient(-0.3, 0, 0.5, 0.1);
	brass.addColorStop(0, dark ? "#a8742c" : "#8f5e1e");
	brass.addColorStop(0.5, dark ? "#e8b866" : "#c98f3a");
	brass.addColorStop(1, dark ? "#b5803a" : "#9a6722");
	ctx.globalAlpha = dark ? 0.72 : 0.78;
	ctx.fillStyle = brass;
	ctx.fill();
	traceBell(ctx);
	ctx.fillStyle = dark ? "#6a4618" : "#6b4413";
	ctx.fill();
	ctx.strokeStyle = brass;
	ctx.lineWidth = 0.02;
	ctx.stroke();
	ctx.fillStyle = dark ? "#f7dca0" : "#f2d089";
	ctx.strokeStyle = dark ? "#6a4618" : "#6b4413";
	ctx.lineWidth = 0.012;
	for (const [i, key] of SAX_KEYS.entries()) {
		const down = c.reduced ? 0 : Math.max(0, Math.sin(t * 5 + i * 2.4)) ** 2;
		ctx.beginPath();
		ctx.arc(key.x, key.y, 0.034 - down * 0.01, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	}
	ctx.strokeStyle = dark ? "#2a1c12" : "#3c2814";
	ctx.lineWidth = 0.045;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(-0.38, -0.36);
	ctx.lineTo(-0.41, -0.27);
	ctx.stroke();
	ctx.restore();
}

/** The counter the player stands on: a long wooden top with a lit front lip, the grain running along it. */
function paintCounter(g: CanvasRenderingContext2D, w: number, h: number, top: number, dark: boolean): void {
	const wood = g.createLinearGradient(0, top, 0, h);
	wood.addColorStop(0, dark ? "#3a2618" : "#a8784a");
	wood.addColorStop(0.18, dark ? "#24170f" : "#8a5e36");
	wood.addColorStop(1, dark ? "#120b07" : "#6a4626");
	g.globalAlpha = dark ? 0.95 : 0.5;
	g.fillStyle = wood;
	g.beginPath();
	g.moveTo(0, top + 2);
	g.quadraticCurveTo(w * 0.6, top - 2, w + 4, top);
	g.lineTo(w + 4, h);
	g.lineTo(0, h);
	g.fill();
	g.strokeStyle = dark ? "#e8b866" : "#f6dcae";
	g.globalAlpha = dark ? 0.35 : 0.7;
	g.lineWidth = 1;
	g.beginPath();
	g.moveTo(0, top + 2);
	g.quadraticCurveTo(w * 0.6, top - 2, w + 4, top);
	g.stroke();
	g.strokeStyle = dark ? "#5a3a22" : "#6a4626";
	g.globalAlpha = 0.3;
	for (let i = 1; i < 5; i++) {
		const y = top + i * h * 0.014;
		g.beginPath();
		g.moveTo(w * 0.3, y);
		g.bezierCurveTo(w * 0.5, y + 2, w * 0.75, y - 2, w + 4, y + 1);
		g.stroke();
	}
	g.globalAlpha = 1;
	dissolve(g, w, h, { left: [0.3, 0.55], bottom: [1, 0.93] });
}

/** A coffee cup on its saucer, steam curling off it. */
function drawCup(c: SceneContext, x: number, y: number, s: number): void {
	const { ctx, t, dark } = c;
	ctx.fillStyle = dark ? "#d8cbb4" : "#fbf4e6";
	ctx.strokeStyle = dark ? "#8a7258" : "#8a6a48";
	ctx.lineWidth = 0.8;
	ctx.globalAlpha = dark ? 0.8 : 0.95;
	ctx.beginPath();
	ctx.ellipse(x, y, s * 0.75, s * 0.12, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	ctx.beginPath();
	ctx.moveTo(x - s * 0.42, y - s * 0.62);
	ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.02, x, y - s * 0.02);
	ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.02, x + s * 0.42, y - s * 0.62);
	ctx.closePath();
	ctx.fill();
	ctx.stroke();
	ctx.beginPath();
	ctx.ellipse(x + s * 0.5, y - s * 0.38, s * 0.14, s * 0.16, 0, -Math.PI * 0.6, Math.PI * 0.6);
	ctx.stroke();
	ctx.fillStyle = dark ? "#2a160a" : "#4a2a14";
	ctx.beginPath();
	ctx.ellipse(x, y - s * 0.62, s * 0.4, s * 0.07, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.strokeStyle = dark ? "#f0e4cc" : "#8a7a66";
	ctx.lineCap = "round";
	ctx.lineWidth = 1.1;
	for (let i = 0; i < 2; i++) {
		const k = (t * 0.22 + i * 0.5) % 1;
		ctx.globalAlpha = Math.sin(k * Math.PI) * (dark ? 0.45 : 0.55);
		ctx.beginPath();
		for (let j = 0; j <= 10; j++) {
			const v = j / 10;
			const sx = x + (i - 0.5) * s * 0.3 + Math.sin(v * 5 + t * 1.3 + i * 2) * s * 0.12 * (0.4 + v) + c.gust * v * 10;
			ctx.lineTo(sx, y - s * 0.75 - (k * 0.6 + v * 0.9) * s);
		}
		ctx.stroke();
	}
	ctx.lineCap = "butt";
	ctx.globalAlpha = 1;
}

/** ジャズ: a 喫茶 after hours. One record turning under the lamp, a sax answering it, the tune climbing out of both. */
export const jazz: ScenePainter<JazzState> = {
	id: "jazz",
	veil: { light: "rgba(246,236,220,0.1)", dark: "rgba(22,16,12,0.1)" },
	fieldGlyphs: "、。・♩",
	kanji: "音",
	init: () => ({ record: createSlot(), counter: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const unit = Math.min(w, h * 0.34);
		const r = unit * 0.3;
		const x = w * 0.91;
		const y = h * 0.755;

		// The lamp swings a little on its cord, and its pool on the table with it
		const swing = c.reduced ? 0 : Math.sin(t * 0.9) * 0.045;
		const lamp = dark ? "236,176,92" : "214,142,56";
		const breath = 0.9 + 0.1 * Math.sin(t * 2.1) * Math.sin(t * 0.7);
		glow(ctx, lamp, w * (0.6 + swing), h * 0.06, w * 0.95, (dark ? 0.42 : 0.36) * breath);
		glow(ctx, lamp, x + swing * w, y, unit * 0.78, (dark ? 0.34 : 0.4) * breath, 0.9);

		const top = h * 0.88;
		ctx.drawImage(
			cached(s.counter, c, w, h, (g) => paintCounter(g, w, h, top, dark)),
			0,
			0,
			w,
			h,
		);
		drawCup(c, w * 0.62, top + 1, w * 0.07);
		// Dust turning in the lamp light
		for (let i = 0; i < 9; i++) {
			const at = wander(t * 0.25, i * 3.7);
			glow(ctx, lamp, w * (0.72 + at.x * 0.22 + swing), h * (0.62 + at.y * 0.14), 1.8, (0.3 + 0.4 * Math.abs(Math.sin(t * 0.8 + i))) * breath);
		}
		// The beat goes out across the table
		ctx.strokeStyle = dark ? "#e8b866" : "#9a6722";
		ctx.lineWidth = 1;
		for (let i = 0; i < 3 && !c.reduced; i++) {
			const k = (t * 0.28 + i / 3) % 1;
			ctx.globalAlpha = (1 - k) * 0.3;
			ctx.beginPath();
			ctx.arc(x, y, r * (1.03 + k * 0.5), 0, Math.PI * 2);
			ctx.stroke();
		}
		const ink: RecordInk = dark
			? { disc: "#120c08", groove: "#c9a878", label: "#b5662a", mark: "#f7e2bc", shine: "#ffe2b0" }
			: { disc: "#33241a", groove: "#c8a67c", label: "#b0521a", mark: "#fbeccd", shine: "#ffe9c4" };
		drawRecord(c, s.record, x, y, r, ink, "音", dark ? 0.92 : 0.84);
		ctx.globalAlpha = 0.9;
		drawToneArm(c, x, y, r, dark ? "#cbb79a" : "#7a6650", dark ? "#e8b866" : "#b0521a");

		drawSaxOnStand(c, w * 0.76, h * 0.565, unit * 0.36);
		const colors = dark ? ["#f0c987", "#e0a050", "#f7e2bc"] : ["#8a4a16", "#b0621e", "#5e3512"];
		risingNotes(c, { x: w * 0.9, y: h * 0.55, n: 5, seed: 4, rise: h * 0.17, spread: w * 0.3, size: w * 0.036, colors, life: 5.5 });
		risingNotes(c, { x: x - r * 0.5, y: y - r * 0.75, n: 6, seed: 9, rise: h * 0.2, spread: w * 0.26, size: w * 0.04, colors });
	},
};
