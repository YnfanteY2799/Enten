import { blob, decodeRings, goldLeaf, granulate, ringPoints, ringsBox, ringsPath, sprinkle, surface, type Brush } from "./brush.ts";
import { PIGMENT, vary } from "./palette.ts";
import { KORIN } from "./traced/korin.ts";
import { range } from "./noise.ts";

import type { Painting, Vec } from "./types.ts";

const RIVER = decodeRings(KORIN.river);
const BANDS = decodeRings(KORIN.bands);
const SILVER = decodeRings(KORIN.silver);
const TRUNKS = decodeRings(KORIN.trunks);

const W = 1600;
const H = 900;

function ground(brush: Brush): void {
	goldLeaf(brush, -10, -10, W + 20, H + 20, 52, { light: "#e0bd7f", base: KORIN.palette.gold, deep: "#bf9658" });
	sprinkle(brush, null, 0, 0, W, H, 1600, "#8d6a33", 1.6);
	const c = brush.color;
	for (let i = 0; i < 26; i++) {
		brush.fill(
			blob(range(brush.rng, 0, W), range(brush.rng, 0, H), range(brush.rng, 30, 120), range(brush.rng, 20, 90), 0.5, i + 40),
			"#9a7232",
			range(brush.rng, 0.05, 0.12),
			false,
		);
	}
	c.globalCompositeOperation = "source-over";
}

function river(brush: Brush): void {
	const path = ringsPath(RIVER);
	const c = brush.color;
	const g = c.createLinearGradient(800, 0, 400, 900);
	g.addColorStop(0, "#382d33");
	g.addColorStop(0.5, KORIN.palette.river);
	g.addColorStop(1, "#2a2124");
	brush.fill(path, g, 1, true, "evenodd");
	c.save();
	c.clip(path, "evenodd");
	for (let i = 0; i < 30; i++)
		brush.fill(
			blob(range(brush.rng, 0, 1300), range(brush.rng, 0, 900), range(brush.rng, 40, 140), range(brush.rng, 30, 90), 0.4, i),
			i % 2 ? "#433840" : "#1f181b",
			0.16,
			false,
		);
	granulate(brush, path, 0, 0, 1300, 900, 9000, "#120d10", "#5a4c48");
	c.restore();
	brush.trace(
		[
			[1000, 0],
			[880, 200],
			[1000, 340],
			[1150, 520],
			[1000, 760],
			[500, 840],
			[0, 880],
		],
		140,
	);
}

/** Kōrin's current lines, traced band for band: pale gold-brown pigment over the dark silver, edges slightly bled. */
function waves(brush: Brush): void {
	const bands = ringsPath(BANDS);
	const c = brush.color;
	brush.stroke(bands, "#2a2023", 1.4, 0.35, false);
	brush.fill(bands, KORIN.palette.bands, 1, true, "evenodd");
	c.save();
	c.clip(bands, "evenodd");
	const box = ringsBox(BANDS);
	for (let i = 0; i < 60; i++)
		brush.fill(
			blob(range(brush.rng, box.x, box.x + box.w), range(brush.rng, box.y, box.y + box.h), range(brush.rng, 30, 90), range(brush.rng, 20, 60), 0.4, i + 7),
			i % 2 ? "#7a6248" : "#3e302c",
			0.25,
			false,
		);
	granulate(brush, bands, box.x, box.y, box.w, box.h, 7000, "#2b211d", "#9b8460");
	c.restore();
	const silver = ringsPath(SILVER);
	brush.fill(silver, "#c9c3ba", 0.8, false, "evenodd");
}

/** Tarashikomi: the dark limb wash with pooled grey-green blooms whose edges dry darker. */
function trunks(brush: Brush): void {
	const rng = brush.rng;
	const path = ringsPath(TRUNKS);
	brush.fill(path, "#2c2a2b", 1, true, "evenodd");
	const c = brush.color;
	c.save();
	c.clip(path, "evenodd");
	const pts = ringPoints(TRUNKS);
	for (let i = 0; i < 900; i++) {
		const p = pts[Math.floor(rng() * pts.length)];
		if (!p) continue;
		const pool = blob(p[0] + range(rng, -22, 22), p[1] + range(rng, -22, 22), range(rng, 4, 22), range(rng, 3, 16), 0.5, i);
		brush.fill(pool, vary(["#5b5d4c", "#6e6a55", "#3c4037", "#4f5847", "#26252a", "#7b7662"][i % 6] ?? "#555", rng, 0.08), range(rng, 0.25, 0.55), false);
		brush.stroke(pool, "#17171a", range(rng, 0.8, 2), range(rng, 0.2, 0.45), false);
	}
	granulate(brush, path, 0, 0, W, H, 9000, "#111214", "#8b8f7a");
	c.restore();
	brush.stroke(path, "#1b1a1c", 1.2, 0.6, false);
	for (let i = 0; i < 70; i++) {
		const p = pts[Math.floor(rng() * pts.length)];
		if (!p) continue;
		const r = range(rng, 2.5, 5.5);
		brush.fill(blob(p[0], p[1], r, r * 0.85, 0.3, i), "#2f4a2a", 0.9, false);
		brush.fill(blob(p[0] - 1, p[1] - 1, r * 0.55, r * 0.45, 0.3, i + 3), "#5f8a4d", 0.8, false);
	}
	brush.trace(
		[
			[60, 0],
			[160, 200],
			[300, 450],
			[370, 640],
		],
		40,
	);
	brush.trace(
		[
			[1380, 860],
			[1360, 600],
			[1400, 300],
			[1430, 0],
		],
		80,
	);
}

/** Kōrin-ume: five round petals, flat colour, a dotted centre. */
function plumFlower(brush: Brush, x: number, y: number, r: number, petal: string, edge: string, core: string): void {
	const rot = brush.rng() * Math.PI;
	const all = new Path2D();
	for (let i = 0; i < 5; i++) {
		const a = rot + (i / 5) * Math.PI * 2;
		all.moveTo(x + Math.cos(a) * r * 0.55 + r * 0.5, y + Math.sin(a) * r * 0.55);
		all.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, 0, Math.PI * 2);
	}
	brush.fill(all, petal);
	brush.stroke(all, edge, 0.6, 0.7, false);
	const dot = new Path2D();
	dot.arc(x, y, r * 0.26, 0, Math.PI * 2);
	brush.fill(dot, core, 0.9, false);
}

function blossoms(brush: Brush, spots: ReadonlyArray<number>, petal: string, edge: string, core: string): void {
	const rng = brush.rng;
	for (let i = 0; i + 2 < spots.length; i += 3) {
		const x = spots[i] ?? 0;
		const y = spots[i + 1] ?? 0;
		const r = Math.min(9, Math.max(4.5, (spots[i + 2] ?? 4) * 1.6));
		if (rng() < 0.3) {
			const bud = new Path2D();
			bud.arc(x, y, r * 0.45, 0, Math.PI * 2);
			brush.fill(bud, petal);
		} else plumFlower(brush, x, y, r, vary(petal, rng, 0.05), edge, core);
	}
	const pts: Array<Vec> = [];
	for (let i = 0; i + 2 < spots.length; i += 3) pts.push([spots[i] ?? 0, spots[i + 1] ?? 0]);
	if (pts.length > 1) brush.trace(pts.slice(0, 24), 10);
}

/** "Red and White Plum Blossoms", Ogata Kōrin, pair of two-fold screens, MOA Museum of Art. Geometry traced from the screen. */
export const plumBlossoms: Painting = {
	id: "plum-blossoms",
	title: "Red and White Plum Blossoms",
	artist: "Ogata Kōrin",
	width: W,
	height: H,
	focus: [800, 450],
	layers: [
		{ name: "gold leaf", at: 0, span: 0.18, from: [0, 0], to: [W, H], draw: ground },
		{ name: "river", at: 0.14, span: 0.2, from: [1000, 0], to: [300, 900], draw: river },
		{ name: "waves", at: 0.3, span: 0.22, from: [1000, 0], to: [300, 900], draw: waves },
		{ name: "trunks", at: 0.48, span: 0.22, from: [W / 2, H], to: [W / 2, 0], draw: trunks },
		{
			name: "white blossoms",
			at: 0.7,
			span: 0.16,
			from: [380, 640],
			to: [200, 0],
			draw: (b) => blossoms(b, KORIN.whiteBlossoms, PIGMENT.gofun, "#8f8b84", "#c9b46a"),
		},
		{
			name: "red blossoms",
			at: 0.76,
			span: 0.16,
			from: [1360, 700],
			to: [1200, 0],
			draw: (b) => blossoms(b, KORIN.redBlossoms, "#a3262b", "#5e1215", "#e0b25a"),
		},
		{ name: "surface", at: 0, span: 0, from: [0, 0], to: [W, H], draw: (brush) => surface(brush, W, H, "gold", "#6a4a22", 0.04) },
	],
};
