import { blob, decodeRings, dryStroke, grain, granulate, linePath, ringPoints, ringsBox, ringsPath, surface, type Brush } from "./brush.ts";
import { PIGMENT, vary } from "./palette.ts";
import { FUJI } from "./traced/fuji.ts";
import { range } from "./noise.ts";

import type { PaintLayer, Painting, Vec } from "./types.ts";

const W = 1600;
const H = 900;
const SUMMIT: Vec = [470, 70];

type Region = { m: string; c: string; rings: Array<Array<number>> };
const REGIONS: ReadonlyArray<Region> = FUJI.layers.map((l) => ({ m: l.m, c: l.c, rings: decodeRings(l.r) }));

function paper(brush: Brush): void {
	const c = brush.color;
	const all = new Path2D();
	all.rect(-10, -10, W + 20, H + 20);
	const g = c.createLinearGradient(0, 0, 0, H);
	g.addColorStop(0, "#e6dbbf");
	g.addColorStop(0.5, "#ede4cd");
	g.addColorStop(1, "#e4d8ba");
	brush.fill(all, g);
	c.filter = "blur(30px)";
	brush.fill(blob(560, 10, 360, 120, 0.4, 1), "#c6a877", 0.45, false);
	for (let i = 0; i < 24; i++)
		brush.fill(blob(range(brush.rng, 0, W), range(brush.rng, 0, H), range(brush.rng, 60, 220), range(brush.rng, 40, 120), 0.4, i), "#cdb68e", 0.12, false);
	c.filter = "none";
	grain(brush, 0, 0, W, H, 6000, "#8a7a60", 0.22);
}

/** Paint a traced ink tone: soft-edged wash, then Tessai's dry, slanting brush texture inside it. */
function region(region: Region): (brush: Brush) => void {
	return (brush) => {
		const rng = brush.rng;
		const c = brush.color;
		const path = ringsPath(region.rings);
		const box = ringsBox(region.rings);
		const area = Math.max(1, box.w * box.h);
		const wash = region.m === "glow" || region.m === "pale";
		c.filter = wash ? "blur(24px)" : "blur(2.5px)";
		brush.fill(path, region.c, wash ? 0.55 : 0.9, true, "evenodd");
		c.filter = "none";
		if (wash) return;
		c.save();
		c.clip(path, "evenodd");
		const dark = region.m === "ink" || region.m === "dark";
		// Striations raking down from the summit, the way the cone is drawn in the screen.
		const lines = new Path2D();
		const lights = new Path2D();
		for (let i = 0; i < area / 260; i++) {
			const x = range(rng, box.x, box.x + box.w);
			const y = range(rng, box.y, Math.min(box.y + box.h, 560));
			const dx = x - SUMMIT[0];
			const dy = Math.max(1, y - SUMMIT[1]);
			const d = Math.hypot(dx, dy);
			const l = range(rng, 30, 140);
			const target = rng() < 0.6 ? lines : lights;
			target.moveTo(x, y);
			target.lineTo(x + (dx / d) * l + range(rng, -3, 3), y + (dy / d) * l);
		}
		brush.stroke(lines, dark ? "#1b1d1a" : "#3a3b33", 0.8, 0.24, false);
		brush.stroke(lights, "#d6d0b6", 0.8, 0.22, false);
		for (let i = 0; i < area / (dark ? 700 : 1100); i++) {
			const x = range(rng, box.x, box.x + box.w);
			const y = range(rng, box.y, box.y + box.h);
			// Strokes fall away from the summit, steeper near the peak and flatter in the forest belt.
			const a = (x < 480 ? Math.PI * 0.72 : Math.PI * 0.28) + range(rng, -0.25, 0.25) - (y > 600 ? (x < 480 ? -0.5 : 0.5) * 0.6 : 0);
			const l = range(rng, 10, 40);
			dryStroke(
				brush,
				[
					[x, y],
					[x + Math.cos(a) * l, y + Math.sin(a) * l],
				],
				range(rng, 2, 6),
				1,
				rng() < 0.55 ? vary(PIGMENT.sumi, rng, 0.05) : "#bdb89e",
				range(rng, 0.15, dark ? 0.5 : 0.35),
				0.6,
			);
		}
		if (dark)
			for (let i = 0; i < area / 500; i++)
				brush.fill(
					blob(range(rng, box.x, box.x + box.w), range(rng, box.y, box.y + box.h), range(rng, 1.5, 4), range(rng, 1, 3), 0.5, i),
					"#1e211e",
					range(rng, 0.3, 0.7),
					false,
				);
		granulate(brush, path, box.x, box.y, box.w, box.h, area / 80, "#262822", "#d8d2b8");
		c.restore();
		const p = ringPoints(region.rings).filter((_, i) => i % 40 === 0);
		if (p.length > 1) brush.trace(p.slice(0, 24), 30);
	};
}

const TIMING: Record<string, { at: number; span: number; from: Vec; to: Vec }> = {
	pale: { at: 0.08, span: 0.12, from: [480, 60], to: [1200, 800] },
	glow: { at: 0.1, span: 0.12, from: [480, 60], to: [1200, 800] },
	light: { at: 0.18, span: 0.18, from: [480, 60], to: [900, 900] },
	mid: { at: 0.3, span: 0.2, from: [480, 60], to: [900, 900] },
	dark: { at: 0.44, span: 0.2, from: [480, 200], to: [1100, 900] },
	ink: { at: 0.56, span: 0.18, from: [0, 500], to: [1500, 900] },
};

const LAYERS: Array<PaintLayer> = [{ name: "paper", at: 0, span: 0.1, from: [0, 0], to: [W, H], draw: paper }];
for (const r of REGIONS) {
	const t = TIMING[r.m] ?? { at: 0.3, span: 0.2, from: [0, 0], to: [W, H] };
	LAYERS.push({ name: r.m, ...t, draw: region(r) });
}
LAYERS.push({ name: "inscription", at: 0.76, span: 0.18, from: [1580, 0], to: [1360, 560], draw: inscription });
LAYERS.push({ name: "surface", at: 0, span: 0, from: [0, 0], to: [W, H], draw: (brush) => surface(brush, W, H, "paper", "#8c6f45", 0.1) });

/** Running-script columns: abstract brush marks, not real characters, set right to left like the inscription. */
function inscription(brush: Brush): void {
	const rng = brush.rng;
	const cols = 11;
	for (let col = 0; col < cols; col++) {
		const x = 1570 - col * 21;
		const bottom = col >= 9 ? range(rng, 300, 420) : range(rng, 470, 520);
		for (let y = 14 + (col >= 9 ? 40 : 0); y < bottom; y += range(rng, 24, 32)) {
			const strokes = Math.floor(range(rng, 2, 6));
			for (let s = 0; s < strokes; s++) {
				const kind = rng();
				const sx = x + range(rng, -7, 7);
				const sy = y + range(rng, -8, 8);
				const end: Vec =
					kind < 0.4
						? [sx + range(rng, 6, 13), sy + range(rng, -2, 2)]
						: kind < 0.75
							? [sx + range(rng, -2, 2), sy + range(rng, 6, 14)]
							: [sx + range(rng, -8, 8), sy + range(rng, 4, 9)];
				brush.stroke(
					linePath([[sx, sy], [(sx + end[0]) / 2 + range(rng, -2, 2), (sy + end[1]) / 2 + range(rng, -2, 2)], end]),
					PIGMENT.sumi,
					range(rng, 0.9, 2.2),
					range(rng, 0.7, 0.92),
				);
			}
		}
	}
	for (const [x, y, s] of [
		[1372, 520, 18],
		[1372, 548, 18],
		[1576, 8, 12],
	] as const) {
		const seal = new Path2D();
		seal.rect(x, y, s, s);
		brush.fill(seal, vary("#b5452f", rng, 0.05), 0.85);
		brush.stroke(seal, "#efe2cf", 1.2, 0.6, false);
	}
}

/** "Mount Fuji" (Fuji-san zu), Tomioka Tessai, 1898, right screen of a pair, Kiyoshikōjin Seichōji Tessai Museum. Ink tones traced from the screen. */
export const mountFuji: Painting = {
	id: "mount-fuji",
	title: "Mount Fuji",
	artist: "Tomioka Tessai",
	width: W,
	height: H,
	focus: [620, 470],
	layers: LAYERS,
};
