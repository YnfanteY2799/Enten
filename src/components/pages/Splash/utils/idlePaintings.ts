import type { InkColor, InkHandle } from "@/components/ui/animated/backgrounds/ink/Ink.tsx";

export type Uv = readonly [number, number];

export type PaintStroke = {
	color: InkColor;
	/** UV polyline (0..1, y up from the bottom). */
	points: ReadonlyArray<Uv>;
	/** Relative weight inside the 10 s paint budget. */
	weight: number;
	/** Soft dabs along the path instead of a continuous line. */
	wash?: boolean;
	sigma?: number;
	amount?: number;
};

export type IdlePainting = {
	id: string;
	/** Caption shown while this homage is being painted. */
	label: string;
	strokes: ReadonlyArray<PaintStroke>;
};

export type HomagePhase = "paint" | "hold" | "erase";

export type HomageState = { painting: IdlePainting; phase: HomagePhase } | null;

const IDLE_MS = 30_000;
const PAINT_MS = 10_000;
const HOLD_MS = 20_000;
const ERASE_MS = 1_800;

/** Softened homage palettes — channel peak stays under the splash ink cap. */
const AUTUMN = {
	water: [0.1, 0.2, 0.42] as InkColor,
	waterDeep: [0.06, 0.12, 0.32] as InkColor,
	ripple: [0.4, 0.42, 0.48] as InkColor,
	foam: [0.42, 0.44, 0.46] as InkColor,
	branch: [0.1, 0.09, 0.08] as InkColor,
	rock: [0.22, 0.24, 0.2] as InkColor,
	moss: [0.14, 0.26, 0.14] as InkColor,
	vermilion: [0.48, 0.14, 0.08] as InkColor,
	terracotta: [0.42, 0.18, 0.1] as InkColor,
	amber: [0.48, 0.28, 0.1] as InkColor,
	sage: [0.22, 0.32, 0.26] as InkColor,
	vein: [0.44, 0.36, 0.14] as InkColor,
};

const PLUM = {
	red: [0.48, 0.1, 0.08] as InkColor,
	blush: [0.4, 0.14, 0.14] as InkColor,
	white: [0.44, 0.42, 0.4] as InkColor,
	stream: [0.06, 0.07, 0.12] as InkColor,
	gold: [0.46, 0.34, 0.1] as InkColor,
};

const TESSAI = {
	sumi: [0.08, 0.07, 0.06] as InkColor,
	wet: [0.16, 0.14, 0.12] as InkColor,
	seal: [0.48, 0.12, 0.08] as InkColor,
	dust: [0.28, 0.24, 0.18] as InkColor,
};

const CYPRESS = {
	trunk: [0.14, 0.1, 0.06] as InkColor,
	bark: [0.22, 0.14, 0.08] as InkColor,
	canopy: [0.1, 0.26, 0.12] as InkColor,
	needle: [0.12, 0.3, 0.14] as InkColor,
	gold: [0.46, 0.36, 0.12] as InkColor,
	deepGold: [0.38, 0.28, 0.1] as InkColor,
};

function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 14): Array<Uv> {
	const pts: Array<Uv> = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		const a = a0 + (a1 - a0) * t;
		pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
	}
	return pts;
}

function line(x0: number, y0: number, x1: number, y1: number, n = 10): Array<Uv> {
	const pts: Array<Uv> = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
	}
	return pts;
}

/** Five-point Japanese maple silhouette (stem → lobes → tip). */
function mapleLeaf(cx: number, cy: number, size: number, angle: number): Array<Uv> {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	function local(x: number, y: number): Uv {
		return [cx + x * c - y * s, cy + x * s + y * c];
	}
	return [
		local(0, 0),
		local(size * 0.22, -size * 0.42),
		local(size * 0.12, -size * 0.18),
		local(size * 0.48, -size * 0.28),
		local(size * 0.28, -size * 0.04),
		local(size, 0),
		local(size * 0.28, size * 0.04),
		local(size * 0.48, size * 0.28),
		local(size * 0.12, size * 0.18),
		local(size * 0.22, size * 0.42),
		local(0, 0),
	];
}

/** Thin crescent used for Taikan's stylized water ripples. */
function crescent(cx: number, cy: number, r: number, angle: number, sweep = 1.7, n = 7): Array<Uv> {
	return arc(cx, cy, r, r * 0.55, angle - sweep * 0.5, angle + sweep * 0.5, n);
}

function leafStroke(color: InkColor, cx: number, cy: number, size: number, angle: number, weight = 0.55): PaintStroke {
	return { color, points: mapleLeaf(cx, cy, size, angle), weight };
}

function veinStroke(cx: number, cy: number, size: number, angle: number): PaintStroke {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	const tip: Uv = [cx + c * size * 0.85, cy + s * size * 0.85];
	return { color: AUTUMN.vein, points: [[cx, cy], tip], weight: 0.2, amount: 0.35, sigma: 0.012 };
}

function blossom(cx: number, cy: number, r: number): Array<Uv> {
	const pts: Array<Uv> = [];
	for (let i = 0; i < 5; i++) {
		const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
		pts.push([cx, cy], [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9]);
	}
	pts.push([cx, cy]);
	return pts;
}

function trunk(x: number, y0: number, y1: number, lean: number, n = 16): Array<Uv> {
	const pts: Array<Uv> = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		const wobble = Math.sin(t * Math.PI * 2.2) * 0.012;
		pts.push([x + lean * t * t + wobble, y0 + (y1 - y0) * t]);
	}
	return pts;
}

/**
 * Stylized ink-dye homages — not reproductions. Each keeps one unmistakable silhouette:
 * autumn = Taikan river + maple canopy · plum = black center stream + red/white sides ·
 * Tessai = sparse black calligraphy · cypress = gold field + giant trunks.
 */
export const IDLE_PAINTINGS: ReadonlyArray<IdlePainting> = [
	{
		id: "autumn-leaves",
		label: "Autumn Leaves — Yokoyama Taikan",
		// Paint order: bank → deep water → ripples → gnarled limbs → maple canopy.
		strokes: [
			{
				color: AUTUMN.rock,
				points: [
					[0.02, 0.12],
					[0.1, 0.28],
					[0.14, 0.48],
					[0.08, 0.62],
					[0.02, 0.55],
				],
				weight: 0.9,
				wash: true,
				sigma: 0.12,
				amount: 0.55,
			},
			{
				color: AUTUMN.moss,
				points: [
					[0.04, 0.22],
					[0.08, 0.34],
					[0.06, 0.44],
					[0.1, 0.52],
				],
				weight: 0.45,
				wash: true,
				sigma: 0.04,
				amount: 0.55,
			},
			{
				color: AUTUMN.waterDeep,
				points: [
					[0.2, 0.08],
					[0.45, 0.12],
					[0.7, 0.2],
					[0.55, 0.38],
					[0.3, 0.42],
					[0.18, 0.28],
				],
				weight: 1.6,
				wash: true,
				sigma: 0.2,
				amount: 0.7,
			},
			{
				color: AUTUMN.water,
				points: [
					[0.25, 0.18],
					[0.5, 0.22],
					[0.72, 0.32],
					[0.6, 0.48],
					[0.35, 0.5],
					[0.22, 0.36],
				],
				weight: 1.4,
				wash: true,
				sigma: 0.16,
				amount: 0.65,
			},
			{
				color: AUTUMN.water,
				points: [
					[0.4, 0.05],
					[0.65, 0.1],
					[0.8, 0.22],
					[0.7, 0.36],
				],
				weight: 0.9,
				wash: true,
				sigma: 0.14,
				amount: 0.5,
			},
			{ color: AUTUMN.ripple, points: crescent(0.32, 0.22, 0.05, 0.4), weight: 0.35, amount: 0.7, sigma: 0.02 },
			{ color: AUTUMN.ripple, points: crescent(0.42, 0.18, 0.055, 0.15), weight: 0.35, amount: 0.7, sigma: 0.02 },
			{ color: AUTUMN.ripple, points: crescent(0.52, 0.26, 0.06, -0.2), weight: 0.35, amount: 0.7, sigma: 0.02 },
			{ color: AUTUMN.ripple, points: crescent(0.38, 0.32, 0.045, 0.6), weight: 0.3, amount: 0.65, sigma: 0.018 },
			{ color: AUTUMN.ripple, points: crescent(0.58, 0.2, 0.05, 0.3), weight: 0.3, amount: 0.65, sigma: 0.02 },
			{ color: AUTUMN.ripple, points: crescent(0.48, 0.36, 0.05, -0.5), weight: 0.3, amount: 0.65, sigma: 0.02 },
			{ color: AUTUMN.ripple, points: crescent(0.62, 0.34, 0.055, 0.1), weight: 0.3, amount: 0.65, sigma: 0.02 },
			{ color: AUTUMN.ripple, points: crescent(0.28, 0.36, 0.04, 0.9), weight: 0.28, amount: 0.6, sigma: 0.018 },
			{ color: AUTUMN.ripple, points: crescent(0.7, 0.28, 0.045, -0.35), weight: 0.28, amount: 0.6, sigma: 0.018 },
			{
				color: AUTUMN.foam,
				points: [
					[0.16, 0.3],
					[0.18, 0.34],
					[0.2, 0.28],
					[0.22, 0.36],
					[0.24, 0.3],
				],
				weight: 0.4,
				wash: true,
				sigma: 0.025,
				amount: 0.55,
			},
			{
				color: AUTUMN.branch,
				points: [
					[0.92, 0.88],
					[0.78, 0.8],
					[0.62, 0.72],
					[0.48, 0.68],
					[0.36, 0.62],
				],
				weight: 1.1,
			},
			{
				color: AUTUMN.branch,
				points: [
					[0.88, 0.95],
					[0.74, 0.9],
					[0.6, 0.84],
					[0.52, 0.76],
				],
				weight: 0.85,
			},
			{
				color: AUTUMN.branch,
				points: [
					[0.7, 0.78],
					[0.58, 0.64],
					[0.5, 0.52],
					[0.46, 0.42],
				],
				weight: 0.9,
			},
			{
				color: AUTUMN.branch,
				points: [
					[0.82, 0.7],
					[0.72, 0.58],
					[0.66, 0.46],
				],
				weight: 0.7,
			},
			{
				color: AUTUMN.branch,
				points: [
					[0.55, 0.7],
					[0.42, 0.58],
					[0.3, 0.52],
				],
				weight: 0.65,
			},
			leafStroke(AUTUMN.vermilion, 0.72, 0.88, 0.11, -0.9),
			veinStroke(0.72, 0.88, 0.11, -0.9),
			leafStroke(AUTUMN.terracotta, 0.84, 0.82, 0.1, -0.4),
			leafStroke(AUTUMN.amber, 0.64, 0.92, 0.1, -1.2),
			veinStroke(0.64, 0.92, 0.1, -1.2),
			leafStroke(AUTUMN.sage, 0.56, 0.86, 0.09, -0.55),
			leafStroke(AUTUMN.vermilion, 0.78, 0.72, 0.1, 0.15),
			veinStroke(0.78, 0.72, 0.1, 0.15),
			leafStroke(AUTUMN.amber, 0.68, 0.78, 0.095, -0.7),
			leafStroke(AUTUMN.terracotta, 0.9, 0.7, 0.09, -0.2),
			leafStroke(AUTUMN.vermilion, 0.58, 0.74, 0.1, -1.0),
			veinStroke(0.58, 0.74, 0.1, -1.0),
			leafStroke(AUTUMN.sage, 0.48, 0.8, 0.085, -0.35),
			leafStroke(AUTUMN.amber, 0.52, 0.66, 0.09, -0.85),
			leafStroke(AUTUMN.vermilion, 0.66, 0.62, 0.095, 0.25, 0.5),
			veinStroke(0.66, 0.62, 0.095, 0.25),
			leafStroke(AUTUMN.terracotta, 0.74, 0.56, 0.085, -0.5, 0.5),
			leafStroke(AUTUMN.amber, 0.44, 0.7, 0.08, -1.15, 0.5),
			leafStroke(AUTUMN.vermilion, 0.38, 0.6, 0.085, -0.65, 0.5),
			leafStroke(AUTUMN.sage, 0.82, 0.58, 0.08, 0.4, 0.45),
			leafStroke(AUTUMN.terracotta, 0.6, 0.52, 0.08, -0.15, 0.45),
			leafStroke(AUTUMN.vermilion, 0.5, 0.58, 0.075, -0.95, 0.45),
			leafStroke(AUTUMN.amber, 0.7, 0.48, 0.07, 0.1, 0.4),
			leafStroke(AUTUMN.vermilion, 0.42, 0.48, 0.07, -0.4, 0.4),
			{
				color: AUTUMN.vermilion,
				points: [
					[0.55, 0.9],
					[0.7, 0.86],
					[0.82, 0.78],
					[0.75, 0.68],
					[0.6, 0.72],
				],
				weight: 1.1,
				wash: true,
				sigma: 0.1,
				amount: 0.45,
			},
			{
				color: AUTUMN.amber,
				points: [
					[0.48, 0.78],
					[0.58, 0.7],
					[0.68, 0.64],
					[0.62, 0.56],
				],
				weight: 0.8,
				wash: true,
				sigma: 0.08,
				amount: 0.4,
			},
			{
				color: AUTUMN.sage,
				points: [
					[0.78, 0.86],
					[0.88, 0.78],
					[0.86, 0.66],
				],
				weight: 0.6,
				wash: true,
				sigma: 0.07,
				amount: 0.35,
			},
		],
	},
	{
		id: "plum-blossoms",
		label: "White and Red Plum Blossoms — Ogata Kōrin",
		strokes: [
			{ color: PLUM.gold, points: arc(0.5, 0.5, 0.12, 0.46, -1.35, 1.35, 22), weight: 1.4, wash: true, sigma: 0.14, amount: 0.6 },
			{
				color: PLUM.stream,
				points: [
					[0.5, 0.04],
					[0.47, 0.22],
					[0.52, 0.4],
					[0.46, 0.58],
					[0.51, 0.76],
					[0.48, 0.96],
				],
				weight: 1.8,
			},
			{
				color: PLUM.stream,
				points: [
					[0.46, 0.08],
					[0.44, 0.3],
					[0.49, 0.5],
					[0.43, 0.7],
					[0.47, 0.92],
				],
				weight: 1.2,
			},
			{ color: PLUM.gold, points: arc(0.5, 0.32, 0.11, 0.07, 0, Math.PI * 2, 14), weight: 0.8, wash: true, sigma: 0.07, amount: 0.7 },
			{ color: PLUM.gold, points: arc(0.5, 0.62, 0.09, 0.06, 0, Math.PI * 2, 12), weight: 0.7, wash: true, sigma: 0.06, amount: 0.65 },
			{ color: PLUM.red, points: blossom(0.2, 0.72, 0.07), weight: 0.9 },
			{ color: PLUM.red, points: blossom(0.28, 0.58, 0.06), weight: 0.8 },
			{ color: PLUM.blush, points: blossom(0.16, 0.48, 0.055), weight: 0.75 },
			{ color: PLUM.red, points: blossom(0.24, 0.36, 0.06), weight: 0.8 },
			{
				color: PLUM.red,
				points: [
					[0.18, 0.78],
					[0.22, 0.7],
					[0.26, 0.62],
					[0.2, 0.54],
					[0.28, 0.44],
				],
				weight: 1,
				wash: true,
				sigma: 0.08,
				amount: 0.75,
			},
			{ color: PLUM.white, points: blossom(0.8, 0.7, 0.07), weight: 0.9 },
			{ color: PLUM.white, points: blossom(0.72, 0.56, 0.06), weight: 0.8 },
			{ color: PLUM.white, points: blossom(0.84, 0.46, 0.055), weight: 0.75 },
			{ color: PLUM.white, points: blossom(0.76, 0.34, 0.06), weight: 0.8 },
			{
				color: PLUM.white,
				points: [
					[0.78, 0.76],
					[0.82, 0.66],
					[0.74, 0.56],
					[0.8, 0.46],
					[0.72, 0.38],
				],
				weight: 1,
				wash: true,
				sigma: 0.08,
				amount: 0.7,
			},
		],
	},
	{
		id: "tessai",
		label: "Nihonga Masterpiece — Tomioka Tessai",
		strokes: [
			{ color: TESSAI.dust, points: arc(0.42, 0.55, 0.28, 0.22, 0.4, Math.PI + 0.2, 12), weight: 0.8, wash: true, sigma: 0.18, amount: 0.2 },
			{
				color: TESSAI.sumi,
				points: [
					[0.28, 0.92],
					[0.3, 0.7],
					[0.26, 0.45],
					[0.32, 0.22],
					[0.28, 0.08],
				],
				weight: 1.6,
			},
			{
				color: TESSAI.sumi,
				points: [
					[0.46, 0.9],
					[0.5, 0.62],
					[0.44, 0.38],
					[0.52, 0.16],
					[0.48, 0.06],
				],
				weight: 1.5,
			},
			{
				color: TESSAI.wet,
				points: [
					[0.62, 0.84],
					[0.68, 0.55],
					[0.6, 0.3],
					[0.66, 0.12],
				],
				weight: 1.2,
			},
			{
				color: TESSAI.sumi,
				points: [
					[0.22, 0.55],
					[0.4, 0.52],
					[0.58, 0.56],
					[0.74, 0.48],
				],
				weight: 1.1,
			},
			{ color: TESSAI.wet, points: arc(0.36, 0.4, 0.14, 0.05, 0.2, Math.PI - 0.1, 10), weight: 0.8 },
			{
				color: TESSAI.sumi,
				points: [
					[0.7, 0.78],
					[0.78, 0.6],
					[0.74, 0.42],
				],
				weight: 0.9,
			},
			{
				color: TESSAI.seal,
				points: [
					[0.8, 0.16],
					[0.84, 0.16],
					[0.84, 0.2],
					[0.8, 0.2],
					[0.8, 0.16],
				],
				weight: 0.7,
				wash: true,
				sigma: 0.035,
				amount: 0.95,
			},
			{
				color: TESSAI.seal,
				points: [
					[0.81, 0.17],
					[0.83, 0.19],
				],
				weight: 0.4,
				wash: true,
				sigma: 0.02,
				amount: 0.8,
			},
		],
	},
	{
		id: "cypress-trees",
		label: "Cypress Trees Screen — Kanō Eitoku",
		strokes: [
			{ color: CYPRESS.gold, points: arc(0.5, 0.5, 0.55, 0.48, 0, Math.PI * 2, 28), weight: 1.6, wash: true, sigma: 0.32, amount: 0.55 },
			{ color: CYPRESS.deepGold, points: line(0.05, 0.12, 0.95, 0.16, 12), weight: 0.8, wash: true, sigma: 0.16, amount: 0.4 },
			{
				color: CYPRESS.gold,
				points: [
					[0.12, 0.7],
					[0.2, 0.75],
					[0.16, 0.62],
				],
				weight: 0.5,
				wash: true,
				sigma: 0.12,
				amount: 0.35,
			},
			{ color: CYPRESS.trunk, points: trunk(0.3, 0.04, 0.94, -0.04), weight: 1.8 },
			{ color: CYPRESS.bark, points: trunk(0.34, 0.06, 0.9, -0.02, 14), weight: 1.2 },
			{ color: CYPRESS.trunk, points: trunk(0.58, 0.02, 0.96, 0.05), weight: 1.8 },
			{ color: CYPRESS.bark, points: trunk(0.62, 0.05, 0.92, 0.03, 14), weight: 1.2 },
			{ color: CYPRESS.trunk, points: trunk(0.44, 0.08, 0.7, 0.02, 10), weight: 0.9 },
			{ color: CYPRESS.canopy, points: arc(0.32, 0.82, 0.16, 0.12, 0.2, Math.PI - 0.2, 14), weight: 1, wash: true, sigma: 0.12, amount: 0.7 },
			{ color: CYPRESS.needle, points: arc(0.6, 0.86, 0.18, 0.13, 0.15, Math.PI - 0.15, 14), weight: 1, wash: true, sigma: 0.13, amount: 0.7 },
			{ color: CYPRESS.canopy, points: arc(0.46, 0.74, 0.12, 0.08, 0.3, Math.PI - 0.2, 10), weight: 0.8, wash: true, sigma: 0.1, amount: 0.55 },
			{
				color: CYPRESS.needle,
				points: [
					[0.28, 0.9],
					[0.34, 0.78],
					[0.3, 0.7],
				],
				weight: 0.6,
				wash: true,
				sigma: 0.08,
				amount: 0.5,
			},
			{
				color: CYPRESS.needle,
				points: [
					[0.64, 0.92],
					[0.7, 0.8],
					[0.66, 0.72],
				],
				weight: 0.6,
				wash: true,
				sigma: 0.08,
				amount: 0.5,
			},
		],
	},
];

function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

function pointOnPath(points: ReadonlyArray<Uv>, t: number): Uv {
	const first = points[0];
	if (!first) return [0.5, 0.5];
	if (points.length === 1) return first;
	const clamped = Math.min(1, Math.max(0, t));
	const scaled = clamped * (points.length - 1);
	const i = Math.min(points.length - 2, Math.floor(scaled));
	const local = scaled - i;
	const a = points[i] ?? first;
	const b = points[i + 1] ?? a;
	return [lerp(a[0], b[0], local), lerp(a[1], b[1], local)];
}

function paintStroke(handle: InkHandle, stroke: PaintStroke, durationMs: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted || stroke.points.length === 0) {
			resolve();
			return;
		}
		handle.lift();
		const start = performance.now();
		let lastT = -1;

		function tick(now: number): void {
			if (signal.aborted) {
				resolve();
				return;
			}
			const t = Math.min(1, (now - start) / Math.max(1, durationMs));
			if (stroke.wash) {
				const step = 1 / Math.max(1, stroke.points.length);
				while (lastT + step < t - 1e-6) {
					lastT += step;
					const [x, y] = pointOnPath(stroke.points, lastT);
					handle.splat(x, y, stroke.color, { sigma: stroke.sigma, amount: stroke.amount });
				}
				if (t >= 1) {
					const [x, y] = pointOnPath(stroke.points, 1);
					handle.splat(x, y, stroke.color, { sigma: stroke.sigma, amount: stroke.amount });
					resolve();
					return;
				}
			} else {
				const [x, y] = pointOnPath(stroke.points, t);
				handle.drawTo(x, y, stroke.color);
				if (t >= 1) {
					handle.lift();
					resolve();
					return;
				}
			}
			requestAnimationFrame(tick);
		}

		requestAnimationFrame(tick);
	});
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted) {
			resolve();
			return;
		}
		const id = window.setTimeout(() => resolve(), ms);
		signal.addEventListener(
			"abort",
			() => {
				window.clearTimeout(id);
				resolve();
			},
			{ once: true },
		);
	});
}

async function eraseCanvas(handle: InkHandle, signal: AbortSignal): Promise<void> {
	const start = performance.now();
	const wash: InkColor = [0.12, 0.11, 0.1];

	await new Promise<void>((resolve) => {
		function tick(now: number): void {
			if (signal.aborted) {
				resolve();
				return;
			}
			const t = Math.min(1, (now - start) / ERASE_MS);
			const angle = t * Math.PI * 4;
			const radius = 0.15 + t * 0.35;
			handle.splat(0.5 + Math.cos(angle) * radius, 0.5 + Math.sin(angle) * radius * 0.7, wash, {
				sigma: 0.18 + t * 0.2,
				amount: 0.08,
				vx: Math.cos(angle + 1.2) * 0.25,
				vy: Math.sin(angle + 1.2) * 0.25,
			});
			if (t >= 1) {
				resolve();
				return;
			}
			requestAnimationFrame(tick);
		}
		requestAnimationFrame(tick);
	});

	if (!signal.aborted) handle.clear();
}

/**
 * After `IDLE_MS` without pointer/key activity, cycles stylized ink homages:
 * 10 s paint → 20 s hold → erase/clean → next.
 */
export function startIdlePaintingLoop(getHandle: () => InkHandle | null, onHomage: (state: HomageState) => void): () => void {
	let abort: AbortController | null = null;
	let idleTimer = 0;
	let running = false;

	function clearIdle(): void {
		window.clearTimeout(idleTimer);
	}

	function stopPainting(): void {
		abort?.abort();
		abort = null;
		running = false;
		onHomage(null);
	}

	function bumpActivity(): void {
		if (running) stopPainting();
		clearIdle();
		idleTimer = window.setTimeout(() => {
			void runPaintings();
		}, IDLE_MS);
	}

	async function runPaintings(): Promise<void> {
		if (running) return;
		const handle = getHandle();
		if (!handle) return;
		running = true;
		abort = new AbortController();
		const { signal } = abort;
		let index = 0;

		while (!signal.aborted) {
			const painting = IDLE_PAINTINGS[index % IDLE_PAINTINGS.length];
			if (!painting) break;

			onHomage({ painting, phase: "paint" });
			await wait(32, signal);
			if (signal.aborted) break;
			const weightSum = painting.strokes.reduce((sum, stroke) => sum + stroke.weight, 0);
			for (const stroke of painting.strokes) {
				if (signal.aborted) break;
				const durationMs = (stroke.weight / Math.max(weightSum, 1e-6)) * PAINT_MS;
				await paintStroke(handle, stroke, durationMs, signal);
			}
			if (signal.aborted) break;

			onHomage({ painting, phase: "hold" });
			await wait(HOLD_MS, signal);
			if (signal.aborted) break;

			onHomage({ painting, phase: "erase" });
			await wait(32, signal);
			if (signal.aborted) break;
			await eraseCanvas(handle, signal);
			if (signal.aborted) break;

			index += 1;
		}

		running = false;
		onHomage(null);
	}

	function onPointer(): void {
		bumpActivity();
	}

	function onKey(): void {
		bumpActivity();
	}

	window.addEventListener("pointermove", onPointer, { passive: true });
	window.addEventListener("pointerdown", onPointer, { passive: true });
	window.addEventListener("keydown", onKey);
	bumpActivity();

	return () => {
		clearIdle();
		stopPainting();
		window.removeEventListener("pointermove", onPointer);
		window.removeEventListener("pointerdown", onPointer);
		window.removeEventListener("keydown", onKey);
	};
}
