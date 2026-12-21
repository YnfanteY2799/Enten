import { cached, createSlot, lean, quietLane, type Point, type Slot } from "../themes/shared.ts";
import { fireflies, flock, glow, meteor, mod, twinkles } from "../life.ts";
import { INK_FONT, hash2, mulberry32 } from "../math.ts";

import type { ScenePainter } from "../types.ts";

type TanabataState = { sky: Slot; bamboo: Slot };

/** The wish strips, one in each of the five colours: where each hangs (0 foot to 1 tip of the stem), how far off it, how low, and its wish. */
const STRIPS = [
	{ u: 0.5, out: -0.05, drop: 0.1, ink: 2, wish: "無病息災" },
	{ u: 0.62, out: -0.01, drop: 0.27, ink: 1, wish: "恋成就" },
	{ u: 0.74, out: 0.01, drop: 0.09, ink: 3, wish: "星に願い" },
	{ u: 0.86, out: 0.02, drop: 0.23, ink: 4, wish: "夢叶う" },
	{ u: 0.97, out: 0.02, drop: 0.08, ink: 0, wish: "家内安全" },
] as const;

/** 五色: the five colours, blue-green, red, yellow, white and purple. */
const PAPER_DARK = ["#5fa8a0", "#d8604a", "#dfb658", "#ece4d2", "#9a7cc4"] as const;
const PAPER_LIGHT = ["#4f9a92", "#cf4f38", "#e0b04a", "#fbf7ec", "#8a69b8"] as const;

/** The stem: rises from the bottom right and bows over to the left under its own weight. */
function stem(w: number, h: number, u: number): Point {
	const unit = Math.min(w, h * 0.34);
	const a = { x: w * 0.97, y: h * 0.84 };
	const b = { x: w * 0.95, y: h * 0.84 - unit * 1.16 };
	const d = { x: w * 0.95 - unit * 0.42, y: h * 0.84 - unit * 1.02 };
	const k = 1 - u;
	return { x: k * k * a.x + 2 * k * u * b.x + u * u * d.x, y: k * k * a.y + 2 * k * u * b.y + u * u * d.y };
}

function paintSky(g: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
	const rng = mulberry32(707);
	// 天の川: a soft river of light, then the stars that make it
	g.save();
	g.translate(w * 0.62, h * 0.55);
	g.rotate(-0.62);
	g.scale(1, 0.2);
	const river = g.createRadialGradient(0, 0, 0, 0, 0, w * 0.95);
	river.addColorStop(0, dark ? "rgba(132,150,228,0.3)" : "rgba(86,108,178,0.22)");
	river.addColorStop(0.6, dark ? "rgba(120,130,210,0.12)" : "rgba(90,110,180,0.09)");
	river.addColorStop(1, "rgba(110,120,200,0)");
	g.fillStyle = river;
	g.fillRect(-w, -w, w * 2, w * 2);
	g.restore();
	for (let i = 0; i < 560; i++) {
		const along = (rng() - 0.5) * w * 1.7;
		const off = ((rng() + rng() + rng()) / 1.5 - 1) * w * 0.2;
		if (Math.abs(off - w * 0.015) < w * 0.018 && rng() < 0.7) continue;
		g.fillStyle = rng() < 0.16 ? (dark ? "#ffd9a8" : "#a8683a") : dark ? "#e6ebff" : "#35508c";
		g.globalAlpha = (0.2 + rng() * 0.65) * Math.max(0, 1 - Math.abs(along) / (w * 0.9));
		g.beginPath();
		g.arc(w * 0.62 + along * 0.814 + off * 0.581, h * 0.55 - along * 0.581 + off * 0.814, 0.35 + rng() ** 4 * 1.15, 0, Math.PI * 2);
		g.fill();
	}
}

function leaf(g: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number): void {
	const wide = len * 0.12;
	g.save();
	g.translate(x, y);
	g.rotate(angle);
	g.beginPath();
	g.moveTo(0, 0);
	g.bezierCurveTo(len * 0.2, -wide, len * 0.55, -wide, len, 0);
	g.bezierCurveTo(len * 0.55, wide * 0.8, len * 0.2, wide * 0.9, 0, 0);
	g.fill();
	g.restore();
}

function paintBamboo(g: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
	const rng = mulberry32(77);
	const unit = Math.min(w, h * 0.34);
	const greens = dark ? ["#3f6b4a", "#5c8f5c", "#86b06c"] : ["#3f7048", "#5c8c50", "#7fa65c"];
	const cane = dark ? "#7fa566" : "#6b9450";
	const joint = dark ? "#c6d99a" : "#3f6434";
	g.lineCap = "butt";
	const joints = 9;
	for (let i = 0; i < joints; i++) {
		const from = i / joints;
		const to = (i + 1) / joints;
		const half = unit * (0.021 * (1 - from) + 0.004);
		g.strokeStyle = cane;
		g.lineWidth = half * 2;
		g.beginPath();
		for (let k = 0; k <= 6; k++) {
			const p = stem(w, h, from + ((to - from) * k) / 6);
			g.lineTo(p.x, p.y);
		}
		g.stroke();
		// Lit edge on the left, ring at the joint
		g.strokeStyle = greens[2] ?? "#86b06c";
		g.lineWidth = half * 0.5;
		g.globalAlpha = 0.7;
		g.beginPath();
		for (let k = 0; k <= 6; k++) {
			const p = stem(w, h, from + ((to - from) * k) / 6);
			g.lineTo(p.x - half * 0.5, p.y - half * 0.3);
		}
		g.stroke();
		g.globalAlpha = 1;
		const p = stem(w, h, to);
		const q = stem(w, h, Math.min(1, to + 0.01));
		const a = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2;
		g.strokeStyle = joint;
		g.lineWidth = Math.max(0.8, half * 0.5);
		g.beginPath();
		g.moveTo(p.x - Math.cos(a) * half * 1.25, p.y - Math.sin(a) * half * 1.25);
		g.lineTo(p.x + Math.cos(a) * half * 1.25, p.y + Math.sin(a) * half * 1.25);
		g.stroke();
	}

	// Twigs with their sprays of hanging leaves, alternating sides up the stem
	for (let i = 0; i < 13; i++) {
		const u = 0.3 + (i / 12) * 0.7;
		const p = stem(w, h, u);
		const side = i % 2 === 0 ? -1 : 1;
		const reach = unit * (0.1 + rng() * 0.1) * (side > 0 ? 0.7 : 1);
		const end = { x: p.x + side * reach, y: p.y - reach * (0.15 + rng() * 0.3) };
		g.strokeStyle = cane;
		g.lineWidth = 0.9;
		g.beginPath();
		g.moveTo(p.x, p.y);
		g.quadraticCurveTo(p.x + side * reach * 0.5, p.y - reach * 0.5, end.x, end.y);
		g.stroke();
		for (let n = 0; n < 7; n++) {
			const at = 0.45 + rng() * 0.55;
			g.fillStyle = greens[Math.floor(rng() * 3)] ?? "#5c8f5c";
			g.globalAlpha = 0.65 + rng() * 0.35;
			leaf(g, p.x + (end.x - p.x) * at, p.y + (end.y - p.y) * at - reach * 0.12, Math.PI * 0.5 - side * (0.15 + rng() * 1.15), unit * (0.075 + rng() * 0.07));
		}
		g.globalAlpha = 1;
	}

	// The cane goes down into the dark rather than ending on a cut
	g.globalCompositeOperation = "destination-out";
	const sink = g.createLinearGradient(0, h * 0.84 - unit * 0.34, 0, h * 0.84);
	sink.addColorStop(0, "rgba(0,0,0,0)");
	sink.addColorStop(1, "rgba(0,0,0,1)");
	g.fillStyle = sink;
	g.fillRect(0, h * 0.84 - unit * 0.34, w, unit * 0.4);
}

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, glow: number, color: string): void {
	const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
	halo.addColorStop(0, color);
	halo.addColorStop(1, "rgba(160,180,255,0)");
	ctx.globalAlpha = 0.38 * glow;
	ctx.fillStyle = halo;
	ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
	ctx.globalAlpha = glow;
	ctx.fillStyle = color;
	ctx.beginPath();
	for (let i = 0; i < 8; i++) {
		const a = (i * Math.PI) / 4;
		const d = i % 2 === 0 ? r * (1.5 + glow * 0.7) : r * 0.32;
		ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
	}
	ctx.closePath();
	ctx.fill();
}

/** 七夕: wishes tied to bamboo, with Orihime and Hikoboshi on either bank of the Milky Way. */
export const tanabata: ScenePainter<TanabataState> = {
	id: "tanabata",
	veil: { light: "rgba(232,236,246,0.1)", dark: "rgba(10,14,26,0.1)" },
	fieldGlyphs: "、。・☆",
	kanji: "星",
	init: () => ({ sky: createSlot(), bamboo: createSlot() }),
	frame: (s, c) => {
		const { ctx, w, h, t, dark } = c;
		const unit = Math.min(w, h * 0.34);
		const sky = cached(s.sky, c, w, h, (g) => paintSky(g, w, h, dark));
		ctx.drawImage(sky, 0, 0, w, h);

		// The two stars brighten in turn, as if answering each other
		const call = c.reduced ? 0 : Math.sin(t * 1.3);
		drawStar(ctx, w * 0.9, h * 0.47, unit * 0.019, 0.8 + call * 0.2, dark ? "#e4ebff" : "#3d5fae");
		drawStar(ctx, w * 0.56, h * 0.7, unit * 0.016, 0.8 - call * 0.2, dark ? "#ffe0b0" : "#b87430");

		// The river runs: sparks carried along it, brightest mid-stream
		for (let i = 0; i < 26 && !c.reduced; i++) {
			const along = mod(hash2(i, 1, 77) + t * (0.018 + hash2(i, 2, 77) * 0.02), 1);
			const x = w * (1.06 - along * 0.86) + Math.sin(t * 0.7 + i) * 3;
			const y = h * 0.55 + (along - 0.5) * w * 0.62 + (hash2(i, 3, 77) - 0.5) * w * 0.2;
			glow(ctx, dark ? "214,224,255" : "70,98,176", x, y, 2.4 + hash2(i, 4, 77) * 2, Math.sin(along * Math.PI) * (0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.7)));
		}
		twinkles(c, { x0: 0.54, x1: 1, y0: 0.43, y1: 0.72, n: 12, seed: 7, color: dark ? "#f2f5ff" : "#35508c", size: unit * 0.011 });
		meteor(c, { every: 6.5, length: 1.1, delay: 2, head: dark ? "#f2f5ff" : "#35508c", tail: dark ? "rgba(242,245,255,0)" : "rgba(53,80,140,0)" });
		// Magpies: in the story they make the bridge the two stars meet on
		flock(c, { every: 21, length: 9, delay: 6, n: 9, y: 0.66, climb: 0.16, span: unit * 0.021, color: dark ? "#c4cdee" : "#2c3a66", alpha: 0.75 });
		ctx.globalAlpha = 1;

		const bow = lean(c, 0.9, 0.55) * 0.012;
		const foot = { x: w * 0.97, y: h * 0.84 };
		ctx.save();
		ctx.translate(foot.x, foot.y);
		ctx.rotate(bow);
		ctx.translate(-foot.x, -foot.y);
		const bamboo = cached(s.bamboo, c, w, h, (g) => paintBamboo(g, w, h, dark));
		ctx.globalAlpha = dark ? 0.82 : 0.78;
		ctx.drawImage(bamboo, 0, 0, w, h);
		// After the leaves, not before: the tip of the spray hangs over the labels
		quietLane(c, dark ? 0.6 : 0.78);

		const papers = dark ? PAPER_DARK : PAPER_LIGHT;
		const sw = unit * 0.075;
		const sh = unit * 0.27;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = `700 ${String(Math.round(sw * 0.7))}px ${INK_FONT}`;
		for (const [i, strip] of STRIPS.entries()) {
			const p = stem(w, h, strip.u);
			ctx.save();
			ctx.translate(p.x - strip.out * unit, p.y + unit * 0.01);
			// Hangs straight whatever the bamboo does, and swings later than it
			ctx.rotate(-bow + lean(c, strip.u * 5 + i, 1.05) * 0.13);
			ctx.globalAlpha = dark ? 0.6 : 0.5;
			ctx.strokeStyle = dark ? "#e9e0c8" : "#4a4034";
			ctx.lineWidth = 0.7;
			ctx.beginPath();
			ctx.moveTo(0, 0);
			ctx.lineTo(0, unit * strip.drop + sh * 0.06);
			ctx.stroke();
			ctx.translate(0, unit * strip.drop);
			// Turning on its string narrows the strip
			ctx.scale(c.reduced ? 1 : 0.82 + 0.18 * Math.cos(t * 0.6 + i * 1.9), 1);
			ctx.globalAlpha = dark ? 0.88 : 0.86;
			ctx.fillStyle = papers[strip.ink];
			ctx.fillRect(-sw / 2, 0, sw, sh);
			ctx.fillStyle = "rgba(255,255,255,0.22)";
			ctx.fillRect(-sw / 2, 0, sw * 0.22, sh);
			ctx.fillStyle = "#221a1c";
			ctx.globalAlpha = 0.8;
			ctx.beginPath();
			ctx.arc(0, sh * 0.06, sw * 0.07, 0, Math.PI * 2);
			ctx.fill();
			for (const [n, glyph] of Array.from(strip.wish).entries()) ctx.fillText(glyph, 0, sh * (0.22 + n * 0.205));
			ctx.restore();
		}
		ctx.restore();
		ctx.globalAlpha = 1;
		fireflies(c, { x0: 0.6, x1: 0.98, y0: 0.7, y1: 0.85, n: 11, seed: 3, rgb: dark ? "214,255,150" : "126,160,40", size: 2.4 });
	},
};
