import { blob, decodeRings, dryStroke, goldLeaf, granulate, linePath, ringPoints, ringsBox, ringsPath, sprinkle, surface, type Brush } from "./brush.ts";
import { EITOKU } from "./traced/eitoku.ts";
import { vary } from "./palette.ts";
import { range } from "./noise.ts";

import type { PaintLayer, Painting, Vec } from "./types.ts";

const W = 1600;
const H = 900;

type Region = { m: string; c: string; rings: Array<Array<number>> };
const REGIONS: ReadonlyArray<Region> = EITOKU.layers.map((l) => ({ m: l.m, c: l.c, rings: decodeRings(l.r) }));

function ground(brush: Brush): void {
	goldLeaf(brush, -10, -10, W + 20, H + 20, 58, { light: EITOKU.palette.goldLight, base: EITOKU.palette.gold, deep: "#b88f55" });
	sprinkle(brush, null, 0, 0, W, H, 1600, "#9c7a3c", 1.6);
}

/** Texture each traced region in the way its material was painted. */
function texture(brush: Brush, region: Region, path: Path2D): void {
	const rng = brush.rng;
	const box = ringsBox(region.rings);
	const pts = ringPoints(region.rings);
	const area = Math.max(1, box.w * box.h);
	const at = (): Vec => {
		const p = pts[Math.floor(rng() * pts.length)] ?? [0, 0];
		return rng() < 0.5 ? [p[0] + range(rng, -25, 25), p[1] + range(rng, -25, 25)] : [range(rng, box.x, box.x + box.w), range(rng, box.y, box.y + box.h)];
	};
	const fill = region.rings.reduce((n, r) => n + r.length, 0) * 4;
	switch (region.m) {
		case "water": {
			for (let i = 0; i < area / 2500; i++) {
				const [x, y] = [range(rng, box.x, box.x + box.w), range(rng, box.y, box.y + box.h)];
				dryStroke(
					brush,
					[
						[x, y],
						[x + range(rng, -5, 5), y + range(rng, 30, 90)],
					],
					range(rng, 4, 12),
					2,
					i % 3 === 0 ? "#3d6283" : "#101b25",
					range(rng, 0.15, 0.32),
					0.5,
				);
			}
			for (let i = 0; i < area / 9000; i++) {
				const [x, y] = [range(rng, box.x, box.x + box.w), range(rng, box.y, box.y + box.h)];
				const len = range(rng, 30, 90);
				const line: Array<Vec> = [];
				for (let s = 0; s <= 1; s += 0.1) line.push([x + s * len, y + Math.sin(s * Math.PI * 2 + i) * 4]);
				brush.stroke(linePath(line), "#b9c9d0", range(rng, 0.8, 1.8), range(rng, 0.3, 0.6), false);
			}
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 60, "#0b131b", "#5d87a8");
			break;
		}
		case "trunk":
		case "shadow": {
			// Bark: fissures and plates, short and mostly along the grain, with knots ringed in ink.
			for (let i = 0; i < fill / 7; i++) {
				const [x, y] = at();
				const a = Math.PI / 2 + range(rng, -0.7, 0.7);
				const l = range(rng, 18, 60);
				dryStroke(
					brush,
					[
						[x, y],
						[x + Math.cos(a) * l * 0.5 + range(rng, -4, 4), y + Math.sin(a) * l * 0.5],
						[x + Math.cos(a) * l, y + Math.sin(a) * l],
					],
					range(rng, 2, 6),
					1,
					rng() < 0.6 ? "#3a271d" : "#93705a",
					range(rng, 0.18, 0.4),
					0.5,
				);
			}
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 50, "#1a110c", "#a98466");
			break;
		}
		case "lichen": {
			for (let i = 0; i < fill / 4; i++) {
				const [x, y] = at();
				brush.fill(blob(x, y, range(rng, 2, 6), range(rng, 2, 5), 0.4, i), rng() < 0.5 ? "#a9b4a6" : "#5f6a52", range(rng, 0.35, 0.7), false);
			}
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 60, "#2a2a22", "#c2c8b2");
			break;
		}
		case "foliage": {
			// Hinoki sprays: short paired leaflet strokes, dark under, bright tips on top.
			for (let i = 0; i < fill * 0.8; i++) {
				const [x, y] = at();
				const a = -Math.PI / 2 + range(rng, -1.2, 1.2);
				const len = range(rng, 14, 32);
				for (let s = 0; s < 4; s++) {
					const u = s / 4;
					const px = x + Math.cos(a) * len * u;
					const py = y + Math.sin(a) * len * u;
					for (const sgn of [-1, 1]) {
						const b = a + sgn * 0.9;
						brush.stroke(
							linePath([
								[px, py],
								[px + Math.cos(b) * len * 0.3, py + Math.sin(b) * len * 0.3],
							]),
							vary(u > 0.6 ? "#7f8a48" : "#3f4a28", rng, 0.1),
							range(rng, 1, 2),
							0.7,
							false,
						);
					}
				}
			}
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 80, "#1e2414", "#9aa86a");
			break;
		}
		default: {
			sprinkle(brush, path, box.x, box.y, box.w, box.h, area / 300, "#e7c27c", 1.5);
			granulate(brush, path, box.x, box.y, box.w, box.h, area / 90, "#5b4524", "#d8b47a");
		}
	}
}

function region(region: Region): (brush: Brush) => void {
	return (brush) => {
		const path = ringsPath(region.rings);
		const c = brush.color;
		const soft = region.m === "goldDeep" || region.m === "ochre";
		if (soft) c.filter = "blur(3px)";
		brush.stroke(path, region.c, 1.2, soft ? 0.4 : 0.8, false);
		brush.fill(path, region.c, soft ? 0.7 : 1, true, "evenodd");
		c.filter = "none";
		c.save();
		c.clip(path, "evenodd");
		texture(brush, region, path);
		c.restore();
		if (region.m === "trunk" || region.m === "shadow") brush.stroke(path, "#24170f", 0.9, 0.35, false);
		const p = ringPoints(region.rings).filter((_, i) => i % 40 === 0);
		if (p.length > 1) brush.trace(p.slice(0, 30), 30);
	};
}

const TIMING: Record<string, { at: number; span: number; from: Vec; to: Vec }> = {
	goldDeep: { at: 0.08, span: 0.12, from: [W, 0], to: [0, H] },
	ochre: { at: 0.12, span: 0.12, from: [0, H], to: [W, 0] },
	water: { at: 0.16, span: 0.14, from: [0, 500], to: [960, 900] },
	lichen: { at: 0.26, span: 0.18, from: [0, H], to: [W, 0] },
	trunk: { at: 0.36, span: 0.2, from: [1060, H], to: [600, 0] },
	shadow: { at: 0.44, span: 0.2, from: [1060, H], to: [600, 0] },
	foliage: { at: 0.62, span: 0.3, from: [900, 400], to: [150, 100] },
};

const LAYERS: Array<PaintLayer> = [{ name: "gold leaf", at: 0, span: 0.14, from: [W, 0], to: [0, H], draw: ground }];
for (const r of REGIONS) {
	const t = TIMING[r.m] ?? { at: 0.3, span: 0.2, from: [0, 0], to: [W, H] };
	LAYERS.push({ name: r.m, ...t, draw: region(r) });
}
LAYERS.push({ name: "surface", at: 0, span: 0, from: [0, 0], to: [W, H], draw: (brush) => surface(brush, W, H, "gold", "#5a3e1e", 0.05) });

/** "Cypress Trees" (Hinoki-zu byōbu), Kanō Eitoku, eight-fold screen, Tokyo National Museum. Regions traced from the screen. */
export const cypressTrees: Painting = {
	id: "cypress-trees",
	title: "Cypress Trees",
	artist: "Kanō Eitoku",
	width: W,
	height: H,
	focus: [1000, 450],
	layers: LAYERS,
};
