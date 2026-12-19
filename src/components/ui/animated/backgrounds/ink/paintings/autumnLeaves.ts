import { blob, dryStroke, granulate, linePath, ringPoints, ringsBox, ringsPath, sprinkle, surface, decodeRings, type Brush } from "./brush.ts";
import { TAIKAN } from "./traced/taikan.ts";
import { vary } from "./palette.ts";
import { range } from "./noise.ts";

import type { PaintLayer, Painting, Vec } from "./types.ts";

const W = 1600;
const H = 900;

type Region = { m: string; c: string; rings: Array<Array<number>> };
const REGIONS: ReadonlyArray<Region> = TAIKAN.layers.map((l) => ({ m: l.m, c: l.c, rings: decodeRings(l.r) }));

/** Japanese maple: seven pointed lobes on a fan, veins ruled in a darker tone. */
function mapleLeaf(brush: Brush, x: number, y: number, size: number, angle: number, color: string, vein: string): void {
	const rng = brush.rng;
	const path = new Path2D();
	const lobes = 7;
	const spread = Math.PI * 1.45;
	const step = spread / (lobes - 1);
	const tips: Array<Vec> = [];
	path.moveTo(x, y);
	for (let i = 0; i < lobes; i++) {
		const u = i / (lobes - 1);
		const a = angle - spread / 2 + spread * u;
		const len = size * (0.5 + 0.5 * Math.sin(u * Math.PI)) * range(rng, 0.9, 1.1);
		const tip: Vec = [x + Math.cos(a) * len, y + Math.sin(a) * len];
		tips.push(tip);
		path.quadraticCurveTo(x + Math.cos(a - 0.3) * len * 0.55, y + Math.sin(a - 0.3) * len * 0.55, tip[0], tip[1]);
		path.quadraticCurveTo(
			x + Math.cos(a + 0.3) * len * 0.55,
			y + Math.sin(a + 0.3) * len * 0.55,
			x + Math.cos(a + step / 2) * size * 0.2,
			y + Math.sin(a + step / 2) * size * 0.2,
		);
	}
	path.closePath();
	brush.fill(path, color);
	const veins = new Path2D();
	for (const tip of tips) {
		veins.moveTo(x, y);
		veins.lineTo(x + (tip[0] - x) * 0.85, y + (tip[1] - y) * 0.85);
	}
	brush.stroke(veins, vein, 0.6, 0.6, false);
	brush.stroke(path, vein, 0.5, 0.4, false);
}

/** Silver-white mist over the whole screen, flecked with gold leaf. */
function mist(brush: Brush): void {
	const rng = brush.rng;
	const c = brush.color;
	brush.fill(
		linePath(
			[
				[-10, -10],
				[W + 10, -10],
				[W + 10, H + 10],
				[-10, H + 10],
			],
			true,
		),
		TAIKAN.palette.mist,
	);
	c.filter = "blur(18px)";
	for (let i = 0; i < 60; i++) {
		const x = range(rng, 0, W);
		const y = range(rng, 0, H);
		brush.fill(blob(x, y, range(rng, 60, 220), range(rng, 20, 60), 0.3, i), rng() < 0.5 ? "#d8d6d3" : "#a8a6a8", range(rng, 0.15, 0.35), false);
	}
	c.filter = "none";
	sprinkle(brush, null, 0, 0, W, H, 2600, "#d4b25e", 1.4);
	sprinkle(brush, null, 0, 0, W, H, 1800, "#eceae6", 1.2);
}

/** Kōrin-style wave scales: rows of crescents ruled in a lighter blue. */
function waves(brush: Brush, box: { x: number; y: number; w: number; h: number }): void {
	const rng = brush.rng;
	const path = new Path2D();
	const step = 9;
	for (let y = box.y - step; y < box.y + box.h + step; y += step * 0.7) {
		const off = (Math.round(y / step) % 2) * step * 0.5;
		for (let x = box.x - step + off; x < box.x + box.w + step; x += step) {
			const r = step * range(rng, 0.45, 0.6);
			path.moveTo(x - r, y);
			path.arc(x, y, r, Math.PI, Math.PI * 2);
		}
	}
	brush.stroke(path, "#a8c2e6", 0.8, 0.45, false);
}

/** Paint a traced region, then texture it in the way its material was painted. */
function region(region: Region): (brush: Brush) => void {
	return (brush) => {
		const rng = brush.rng;
		const c = brush.color;
		const path = ringsPath(region.rings);
		const box = ringsBox(region.rings);
		const area = Math.max(1, box.w * box.h);
		const leafy = region.m.startsWith("leaf");
		const soft = region.m === "mistBlue";
		if (soft) c.filter = "blur(4px)";
		brush.stroke(path, region.c, 1.2, soft ? 0.5 : 0.85, false);
		brush.fill(path, region.c, soft ? 0.75 : leafy ? 0.92 : 1, true, "evenodd");
		c.filter = "none";
		c.save();
		c.clip(path, "evenodd");
		if (region.m === "water") {
			waves(brush, box);
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 70, "#1d3f7c", "#8fb0de");
		} else if (region.m === "bark") {
			for (let i = 0; i < area / 1400; i++) {
				const x = range(rng, box.x, box.x + box.w);
				const y = range(rng, box.y, box.y + box.h);
				const a = range(rng, -0.6, 0.6) + (rng() < 0.5 ? 0 : Math.PI / 2);
				const l = range(rng, 20, 60);
				dryStroke(
					brush,
					[
						[x, y],
						[x + Math.cos(a) * l, y + Math.sin(a) * l],
					],
					range(rng, 3, 8),
					1,
					rng() < 0.5 ? "#6e7366" : "#b4b2a2",
					range(rng, 0.2, 0.4),
					0.5,
				);
			}
			for (let i = 0; i < area / 900; i++)
				brush.fill(
					blob(range(rng, box.x, box.x + box.w), range(rng, box.y, box.y + box.h), range(rng, 1.5, 4), range(rng, 1.5, 3), 0.4, i),
					"#5d6b3a",
					range(rng, 0.4, 0.8),
					false,
				);
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 70, "#4a4a44", "#c8c6b8");
		} else if (region.m === "ink") {
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 90, "#2a2424", "#7a706c");
		} else if (soft) {
			sprinkle(brush, path, box.x, box.y, box.w, box.h, area / 600, "#d4b25e", 1.3);
		} else {
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 120, "#5a2018", "#e0a080");
		}
		c.restore();
		if (leafy) {
			// Maple leaves seeded inside the traced mass, left unclipped so the mass edge breaks into leaf points.
			const m = c.getTransform();
			const vein = region.m === "leafPale" ? "#9a6a3e" : "#6e1c12";
			const size = region.m === "leafDark" ? [7, 11] : [8, 13];
			let placed = 0;
			for (let i = 0; i < area / 40 && placed < area / 260; i++) {
				const x = range(rng, box.x, box.x + box.w);
				const y = range(rng, box.y, box.y + box.h);
				if (!c.isPointInPath(path, m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f, "evenodd")) continue;
				placed++;
				mapleLeaf(
					brush,
					x,
					y,
					range(rng, size[0] ?? 8, size[1] ?? 12),
					range(rng, 0, Math.PI * 2),
					vary(region.m === "leafPale" ? (rng() < 0.6 ? "#d98a55" : "#cfa26e") : region.c, rng, 0.08),
					vein,
				);
			}
		}
		const p = ringPoints(region.rings).filter((_, i) => i % 40 === 0);
		if (p.length > 1) brush.trace(p.slice(0, 24), 28);
	};
}

const TIMING: Record<string, { at: number; span: number; from: Vec; to: Vec }> = {
	mistBlue: { at: 0.1, span: 0.12, from: [W, 0], to: [0, H] },
	water: { at: 0.14, span: 0.18, from: [W, 0], to: [0, H] },
	bark: { at: 0.32, span: 0.16, from: [200, H], to: [1200, 0] },
	ink: { at: 0.42, span: 0.14, from: [200, H], to: [1200, 0] },
	leafPale: { at: 0.54, span: 0.16, from: [150, 800], to: [1500, 100] },
	leaf: { at: 0.62, span: 0.18, from: [150, 800], to: [1500, 100] },
	leafDark: { at: 0.74, span: 0.18, from: [150, 800], to: [1500, 100] },
};

const LAYERS: Array<PaintLayer> = [{ name: "silver mist", at: 0, span: 0.12, from: [W, 0], to: [0, H], draw: mist }];
for (const r of REGIONS) {
	const t = TIMING[r.m] ?? { at: 0.3, span: 0.2, from: [0, 0], to: [W, H] };
	LAYERS.push({ name: r.m, ...t, draw: region(r) });
}
LAYERS.push({ name: "surface", at: 0, span: 0, from: [0, 0], to: [W, H], draw: (brush) => surface(brush, W, H, "silk", "#8a7a5c", 0.07) });

/** "Autumn Leaves" (Kōyō), Yokoyama Taikan, 1931, pair of six-fold screens, Adachi Museum of Art. Regions traced from the right screen. */
export const autumnLeaves: Painting = {
	id: "autumn-leaves",
	title: "Autumn Leaves",
	artist: "Yokoyama Taikan",
	width: W,
	height: H,
	focus: [800, 450],
	layers: LAYERS,
};
