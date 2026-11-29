import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";

/**
 * The enchanted blades drawn in cells: one generic katana layout (a smooth rotated shape sampled 4×4 per cell) and a
 * profile per blade (fittings, wrap, tsuba silhouette, steel and hamon). Enten keeps the approved look from the
 * user's reference photo; the others follow the Kagurabachi wiki (notes/blades.md). The saya is never drawn.
 */

type RGB = readonly [number, number, number];

export interface SwordCell {
	/** cell index */
	i: number;
	/** tile colour, or null for a glyph drawn straight over the water (anti-aliased edges) */
	tile: RGB | null;
	ch: string;
	/** FX ink index of the glyph */
	ink: number;
	/** 0 handle, 1 blade, 2 fittings (tsuba, habaki, fuchi, kashira) */
	part: 0 | 1 | 2;
	/** 0..1 the order it is inked in (the hilt first; the blade slides out after, by `draw`) */
	ord: number;
	/** 0..1 from the habaki to the tip (blade cells): where the glint is */
	along: number;
}
export interface SwordLayout {
	cells: Array<SwordCell>;
	/** where a bird perches: just above the end of the tsuka (the kashira) */
	perchX: number;
	perchY: number;
	tipX: number;
	tipY: number;
	/** a point on the cutting edge (the hamon side), u = 0 at the habaki .. 1 at the tip */
	edgeAt: (u: number) => readonly [number, number];
	/** unit vector out of the edge, into the water */
	outX: number;
	outY: number;
	/** unit vector along the blade, towards the tip */
	alongX: number;
	alongY: number;
	/** a point at fraction s of the length (0 = kashira, 1 = tip) and t px across (+ = the edge side) */
	at: (s: number, t: number) => readonly [number, number];
	/** fraction of the length where the blade starts (after the habaki) */
	bladeFrom: number;
	/** tsuka half width, px */
	hT: number;
	/** nailed point-down: where the blade enters the water, and from where along the blade (0..1) it is under it */
	entryX?: number;
	entryY?: number;
	sub?: number;
}

/** material: tile colour, glyph ink (FX ink index), part, and (optionally) glyphs the tile cycles through */
export type Mat = readonly [RGB, number, 0 | 1 | 2, string?];

export interface BladeProfile {
	/** overall length / blade width */
	slender: number;
	/** tsuka half width as a fraction of the blade width */
	tsukaHalf: number;
	/** sori (curve) as a fraction of the length */
	sori: number;
	/** where each section ends, as fractions of the length: kashira, tsuka, fuchi, tsuba, habaki (then the blade) */
	cuts: readonly [number, number, number, number, number];
	/** ito crossings along the tsuka */
	wraps: number;
	kashira: Mat;
	ito: Mat;
	/** the diamonds of samegawa showing between the wraps */
	diamond: Mat;
	fuchi: Mat;
	habaki: Mat;
	steel: Mat;
	spine: Mat;
	/** the hamon (the hardened edge) */
	edge: Mat;
	/** glyph where the hamon bites into the steel */
	edgeGlyph: string;
	/**
	 * The tsuba's silhouette in local px: u along the sword from the tsuba's centre (+ towards the tip), v across
	 * (+ towards the edge); hT = tsuka half width. Null = not part of it.
	 */
	tsuba: (u: number, v: number, hT: number) => Mat | null;
	/** how far the tsuba reaches from its centre, in tsuka half widths (for the bounding box) */
	tsubaReach: number;
	/** width of the hamon from the edge, px, at q px from the habaki (Lb = blade length, wB = blade width) */
	hamon: (q: number, Lb: number, wB: number, cw: number) => number;
	/** the point: the last fraction of the length where the edge sweeps up to the back */
	kissaki: number;
	/** how much the blade narrows towards the point */
	taper: number;
}

/** Where a blade's points are, without laying out its cells: at(s, t) as in SwordLayout, and the tsuka half width. */
export function bladeAxis(p: BladeProfile, ox: number, oy: number, angle: number, L: number, edgeSide: 1 | -1 = 1) {
	const ax = Math.cos(angle);
	const ay = Math.sin(angle);
	const nx = ay * edgeSide;
	const ny = -ax * edgeSide;
	const SORI = L * p.sori;
	return {
		at: (s: number, t: number) => {
			const u = clamp(s, 0, 1);
			const tt = t + SORI * 4 * u * (1 - u);
			return [ox + ax * s * L + nx * tt, oy + ay * s * L + ny * tt] as const;
		},
		hT: (L / p.slender) * p.tsukaHalf,
	};
}

/** quadrant mask (1 TL, 2 TR, 4 BL, 8 BR) -> glyph, same table as the component's */
const QUAD = ["", "`", "'", '"', ",", ":", "/", "/", ".", "\\", ":", "\\", "_", "_", "_", "o"];

/** a line glyph for a direction (screen coords) */
const lineGlyph = (x: number, y: number) => {
	const deg = ((((Math.atan2(-y, x) * 180) / Math.PI) % 180) + 180) % 180;
	return deg < 22 || deg >= 158 ? "-" : deg < 68 ? "/" : deg < 112 ? "|" : "\\";
};

/**
 * Lay a blade out in cells. (ox, oy) = the kashira end; angle = the direction to the tip (radians, screen coords);
 * L = the length end to end; draw = 0..1 how far the blade is out of the habaki (it slides out point first);
 * edgeSide = 1 puts the edge on the right of the direction of travel (clockwise), −1 on the left.
 */
export function layoutBlade(
	p: BladeProfile,
	ox: number,
	oy: number,
	angle: number,
	L: number,
	draw: number,
	cw: number,
	ch: number,
	cols: number,
	rows: number,
	edgeSide: 1 | -1 = 1,
): SwordLayout {
	const ax = Math.cos(angle); // a: along the sword, towards the tip
	const ay = Math.sin(angle);
	const nx = ay * edgeSide; // n: across it, towards the edge
	const ny = -ax * edgeSide;
	const wB = L / p.slender;
	const hB = wB / 2;
	const hT = wB * p.tsukaHalf;
	const SORI = L * p.sori;
	const [S_TSUKA, S_FUCHI, S_TSUBA, S_HABAKI, S_BLADE] = p.cuts.map((c) => c * L);
	const Lb = L - S_BLADE;
	const sTsubaMid = (S_TSUBA + S_HABAKI) / 2;
	const curve = (s: number, len: number) => {
		const u = Math.min(1, Math.max(0, s / len));
		return SORI * 4 * u * (1 - u);
	};
	const K = L * p.kissaki;
	const swordMat = (px: number, py: number): { m: Mat; along: number } | null => {
		const dx = px - ox;
		const dy = py - oy;
		const s = dx * ax + dy * ay;
		const t = dx * nx + dy * ny - curve(s, L);
		// the tsuba first: its silhouette may reach over the fuchi and the habaki
		const tu = s - sTsubaMid;
		if (Math.abs(tu) <= p.tsubaReach * hT && Math.abs(t) <= p.tsubaReach * hT) {
			const m = p.tsuba(tu, t, hT);
			if (m) return { m, along: 0 };
		}
		if (s < 0 || s > L) return null;
		if (s < S_TSUKA) {
			const r = hT * 0.92;
			const u = (S_TSUKA - s) / S_TSUKA;
			return Math.abs(t) <= r * Math.sqrt(Math.max(0, 1 - u * u * 0.55)) ? { m: p.kashira, along: 0 } : null;
		}
		if (s < S_FUCHI) {
			if (Math.abs(t) > hT) return null;
			const P = (S_FUCHI - S_TSUKA) / p.wraps;
			const v = ((s - S_TSUKA) % P) / P - 0.5;
			return { m: Math.abs(t) / hT + 2 * Math.abs(v) < 0.86 ? p.diamond : p.ito, along: 0 };
		}
		if (s < S_TSUBA) return Math.abs(t) <= hT * 1.04 ? { m: p.fuchi, along: 0 } : null;
		if (s < S_HABAKI) return null; // (the tsuba's own shape covers this span)
		if (s < S_BLADE) return Math.abs(t) <= hB * 1.12 ? { m: p.habaki, along: 0 } : null;
		const sr = s - S_BLADE;
		if (sr > draw * Lb) return null;
		const q = sr + (1 - draw) * Lb; // the blade slides out point first
		const hw = hB * (1 - p.taper * (q / Lb));
		let tEdge = hw;
		if (q > Lb - K) tEdge = hw - 2 * hw * ((q - (Lb - K)) / K) ** 1.6;
		if (t < -hw || t > tEdge) return null;
		const along = sr / Lb;
		if (t < -hw + wB * 0.2) return { m: p.spine, along };
		if (tEdge - t < p.hamon(q, Lb, wB, cw)) return { m: p.edge, along };
		return { m: p.steel, along };
	};
	// bounding box
	const ends = [
		[ox, oy],
		[ox + ax * L, oy + ay * L],
	];
	const pad = Math.max(wB * 1.6, p.tsubaReach * hT + wB * 0.5);
	const c0 = Math.max(0, Math.floor((Math.min(...ends.map((e) => e[0])) - pad) / cw));
	const c1 = Math.min(cols - 1, Math.ceil((Math.max(...ends.map((e) => e[0])) + pad) / cw));
	const r0 = Math.max(0, Math.floor((Math.min(...ends.map((e) => e[1])) - pad) / ch));
	const r1 = Math.min(rows - 1, Math.ceil((Math.max(...ends.map((e) => e[1])) + pad) / ch));
	const cells: Array<SwordCell> = [];
	const N = 4;
	const mats: Array<Mat | null> = new Array(N * N);
	const alongs: Array<number> = new Array(N * N);
	const line = lineGlyph(ax, ay);
	for (let r = r0; r <= r1; r++)
		for (let c = c0; c <= c1; c++) {
			let cov = 0;
			for (let j = 0; j < N; j++)
				for (let k = 0; k < N; k++) {
					const w = swordMat((c + (k + 0.5) / N) * cw, (r + (j + 0.5) / N) * ch);
					mats[j * N + k] = w ? w.m : null;
					alongs[j * N + k] = w ? w.along : 0;
					if (w) cov++;
				}
			if (!cov) continue;
			// the main material, and a second one that shows as a glyph
			const counts = new Map<Mat, number>();
			let al = 0;
			let nb = 0;
			for (let q = 0; q < N * N; q++) {
				const m = mats[q];
				if (!m) continue;
				counts.set(m, (counts.get(m) ?? 0) + 1);
				if (m[2] === 1) {
					al += alongs[q];
					nb++;
				}
			}
			const ranked = [...counts.entries()].sort((x, y) => y[1] - x[1]);
			// the cell's material is the one at its centre (crisp wrap, crisp teeth), else the commonest
			const pcx = (c + 0.5) * cw;
			const pcy = (r + 0.5) * ch;
			const centre = swordMat(pcx, pcy)?.m ?? null;
			const main = centre ?? ranked[0][0];
			const quad = (pred: (m: Mat | null) => boolean) => {
				let mask = 0;
				for (let qy = 0; qy < 2; qy++)
					for (let qx = 0; qx < 2; qx++) {
						let n = 0;
						for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) if (pred(mats[(qy * 2 + j) * N + qx * 2 + k])) n++;
						if (n >= 2) mask |= 1 << (qy * 2 + qx);
					}
				return mask;
			};
			const f = cov / (N * N);
			const part = main[2];
			// ink order: the hilt (0 .. 0.3), from the kashira down; the blade is drawn by `draw`
			const sC = (pcx - ox) * ax + (pcy - oy) * ay;
			const ord = part === 1 ? 0 : 0.3 * clamp(sC / Math.max(1, S_BLADE), 0, 1);
			const along = nb ? al / nb : 0;
			if (f < 0.4) {
				// the outline: a line glyph along the sword, or a half-cell mark
				const mask = quad((m) => !!m);
				const chr = mask === 3 || mask === 12 ? QUAD[mask] : mask ? line : f > 0.15 ? "." : "";
				if (chr) cells.push({ i: r * cols + c, tile: null, ch: chr, ink: main[1] === 27 ? 28 : main[1], part, ord, along });
				continue;
			}
			// the main material's own colour (an average would turn a black-and-white wrap grey), dimmed a little on the edges
			const k = f < 1 ? 0.6 + 0.4 * f : 1;
			const tile = [main[0][0] * k, main[0][1] * k, main[0][2] * k] as const;
			let chr = " ";
			let ink = main[1];
			const has = (m: Mat) => counts.get(m) ?? 0;
			if (main === p.ito)
				chr = has(p.diamond) >= 4 ? "x" : "X"; // the ito crossing
			else if (main === p.steel) {
				if (has(p.edge) >= 3) {
					chr = p.edgeGlyph; // the hamon biting in
					ink = p.edge[1];
				}
			} else if (main[3]) chr = main[3][(c * 7 + r * 3) % main[3].length];
			else if (main === p.spine && f < 1) chr = line;
			cells.push({ i: r * cols + c, tile, ch: chr, ink, part, ord, along });
		}
	const at = (s: number, t: number) => {
		const ss = s * L;
		const tt = t + curve(ss, L);
		return [ox + ax * ss + nx * tt, oy + ay * ss + ny * tt] as const;
	};
	return {
		cells,
		perchX: ox - nx * hT + cw,
		perchY: oy - ny * hT - ch * 2.4,
		tipX: ox + ax * L,
		tipY: oy + ay * L,
		edgeAt: (u: number) => {
			const s = S_BLADE + clamp(u, 0, 1) * Lb;
			const hw = hB * (1 - p.taper * ((s - S_BLADE) / Lb));
			const t = curve(s, L) + hw;
			return [ox + ax * s + nx * t, oy + ay * s + ny * t] as const;
		},
		outX: nx,
		outY: ny,
		alongX: ax,
		alongY: ay,
		at,
		bladeFrom: p.cuts[4],
		hT,
	};
}

// ---------------------------------------------------------------- Enten (淵天): the approved look, unchanged

const E_TSUBA: Mat = [[104, 108, 118], 27, 2, "%&8#"];
const E_RIM: Mat = [[170, 174, 184], 28, 2];
const E_SILVER: Mat = [[192, 196, 206], 28, 2];
const ENTEN_CUTS = [0.022, 0.28, 0.29, 0.322, 0.342] as const;

/**
 * Enten, after the user's reference photo: a small silver kashira, a long tsuka (28%) in black ito with dense white
 * diamonds, a silver fuchi, a small oval dark-silver tsuba with a bright rim (about twice the tsuka's width), a silver
 * habaki, then a slim, gently curved blade: mirror-grey, a thin dark back, and a saw-tooth hamon of small white teeth
 * along the whole cutting edge, the edge sweeping up to the point.
 */
export const ENTEN: BladeProfile = {
	slender: 14,
	tsukaHalf: 0.54,
	sori: 0.03,
	cuts: ENTEN_CUTS,
	wraps: 8.5,
	kashira: E_SILVER,
	ito: [[26, 26, 32], 27, 0],
	diamond: [[238, 238, 234], 26, 0],
	fuchi: E_SILVER,
	habaki: [[218, 222, 230], 28, 2],
	steel: [[150, 158, 174], 23, 1],
	spine: [[60, 66, 78], 28, 1],
	edge: [[248, 250, 254], 26, 1],
	edgeGlyph: "^",
	// a thin oval seen edge-on, filling exactly the span between the fuchi and the habaki
	tsuba: (u, v, hT) => {
		const half = ((ENTEN_CUTS[3] - ENTEN_CUTS[2]) / 2) * (hT / 0.54) * 14;
		const e = (u / half) ** 2 + (v / (hT * 2.3)) ** 2;
		return e > 1 ? null : e > 0.5 ? E_RIM : E_TSUBA;
	},
	tsubaReach: 2.4,
	hamon: (q, Lb, wB, cw) => {
		const TEETH = Math.max(cw * 2.2, Lb / 30);
		const tri = 1 - ((((q / TEETH) % 1) + 1) % 1); // saw-tooth: steep on one side
		return Math.max(wB * 0.1, wB * 0.5 * tri);
	},
	kissaki: 0.075,
	taper: 0.18,
};

/** Lay a blade out centred on (cx, cy) instead of by its kashira end. */
export function layoutBladeAt(
	p: BladeProfile,
	cx: number,
	cy: number,
	angle: number,
	L: number,
	draw: number,
	cw: number,
	ch: number,
	cols: number,
	rows: number,
	edgeSide: 1 | -1 = 1,
): SwordLayout {
	return layoutBlade(p, cx - Math.cos(angle) * L * 0.5, cy - Math.sin(angle) * L * 0.5, angle, L, draw, cw, ch, cols, rows, edgeSide);
}

/**
 * Enten for the finale: lying on top of the koi ring, hilt to the right, tip to the left and a touch lower, edge down
 * towards the ring. Just above the ring's top edge when there is room, else as high as the perched pheasant allows.
 * g = the ring; koiHalf = half the ring koi's width (fins included); draw = 0..1 how far the blade is out.
 */
export function entenOnRing(
	g: { cx: number; cy: number; rx: number; ry: number },
	koiHalf: number,
	draw: number,
	cw: number,
	ch: number,
	cols: number,
	rows: number,
): SwordLayout {
	const L = clamp(Math.min(g.rx * 1.3, cols * cw * 0.5), 220, 600);
	const wB = L / ENTEN.slender;
	const y = Math.max(wB * 0.6 + ch * 6, g.cy - g.ry - koiHalf - wB * 0.9);
	const sw = layoutBladeAt(ENTEN, g.cx, y, Math.PI - 0.045, L, draw, cw, ch, cols, rows);
	// the pheasant sits on the tsuka, a little in from the kashira
	const [px, py] = sw.at(0.1, -sw.hT);
	sw.perchX = px;
	sw.perchY = py - ch * 2.4;
	return sw;
}

/** how much of a nailed blade's whole length is under the water */
export const NAIL_SUB = 0.12;

/** mark a blade laid out point-down as nailed into the pond at its entry point */
export function markNailed(sw: SwordLayout, L: number, angle: number, cx: number, cy: number) {
	sw.entryX = cx + Math.cos(angle) * L * (0.5 - NAIL_SUB);
	sw.entryY = cy + Math.sin(angle) * L * (0.5 - NAIL_SUB);
	sw.sub = 1 - NAIL_SUB / Math.max(0.2, 1 - sw.bladeFrom);
}

/**
 * The Enten finale's sword, `nail` 0..1: lying sideways on top of the ring (0), then driven point-down into the pond
 * at the top of the ring (1). Once nailed the pheasant stands on the kashira.
 */
export function entenNailed(
	g: { cx: number; cy: number; rx: number; ry: number },
	koiHalf: number,
	draw: number,
	nail: number,
	cw: number,
	ch: number,
	cols: number,
	rows: number,
): SwordLayout {
	if (nail <= 0) return entenOnRing(g, koiHalf, draw, cw, ch, cols, rows);
	const L0 = clamp(Math.min(g.rx * 1.3, cols * cw * 0.5), 220, 600);
	const wB = L0 / ENTEN.slender;
	const y0 = Math.max(wB * 0.6 + ch * 6, g.cy - g.ry - koiHalf - wB * 0.9);
	const Ln = clamp(L0 * 0.62, 200, 380);
	// the point goes in at the top of the ring (lower, if the hilt would run off the top of the screen)
	const entryY = Math.max(g.cy - g.ry, ch * 7 + Ln * (1 - NAIL_SUB));
	const cyN = entryY - Ln * (0.5 - NAIL_SUB);
	const e = nail * nail * (3 - 2 * nail);
	const angle = Math.PI - 0.045 + (Math.PI / 2 - (Math.PI - 0.045)) * e;
	const L = L0 + (Ln - L0) * e;
	// it lifts a little as it swings up, then drives down
	const cy = y0 + (cyN - y0) * e - Math.sin(Math.PI * e) * 40;
	const sw = layoutBladeAt(ENTEN, g.cx, cy, angle, L, draw, cw, ch, cols, rows);
	if (nail >= 1) {
		markNailed(sw, L, angle, g.cx, cy);
		const [kx, ky] = sw.at(0, 0);
		sw.perchX = kx;
		sw.perchY = ky - 44;
	} else {
		const [px, py] = sw.at(0.1, -sw.hT);
		sw.perchX = px;
		sw.perchY = py - ch * 2.4;
	}
	return sw;
}

// ---------------------------------------------------------------- the other four (notes/blades.md)

/** the normalised radius of (u, v) in an ellipse: < 1 inside, > RIM_IN on its rim band */
const ellR = (u: number, v: number, cu: number, cv: number, ru: number, rv: number) => Math.hypot((u - cu) / ru, (v - cv) / rv);
const RIM_IN = 0.7;

const STEEL: Mat = [[150, 158, 174], 23, 1];
const SPINE: Mat = [[60, 66, 78], 28, 1];
const EDGE: Mat = [[236, 240, 248], 26, 1];

// Magatsumi (勾罪): black ito, dull-gold fittings, a round tsuba of two scalloped halves joined by arches
const G_GOLD: Mat = [[196, 162, 88], 25, 2];
const G_GOLD_DK: Mat = [[128, 100, 50], 25, 2, "%&8#"];
const G_EYE: Mat = [[236, 206, 128], 24, 2, "O"];
const G_SEG: Mat = [[184, 148, 76], 24, 2, "o"];
export const MAGATSUMI: BladeProfile = {
	slender: 14,
	tsukaHalf: 0.54,
	sori: 0.032,
	cuts: [0.024, 0.27, 0.285, 0.33, 0.35],
	wraps: 8,
	kashira: G_GOLD,
	ito: [[16, 14, 18], 24, 0],
	diamond: [[70, 62, 74], 25, 0],
	fuchi: G_GOLD,
	habaki: [[214, 184, 110], 25, 2],
	steel: STEEL,
	spine: SPINE,
	edge: EDGE,
	edgeGlyph: "n",
	tsuba: (u, v, hT) => {
		// the round face, barely squashed so it reads as a hollow ring: a rim of oval segments (nine a half),
		// a bar across joining the halves and two small rings, open between
		const x = u / (hT * 1.05);
		const y = v / (hT * 1.2);
		const r = Math.hypot(x, y);
		const R = 2.8;
		const th = Math.atan2(y, x);
		const seg = Math.abs(Math.cos(th * 9));
		if (r > R * (0.92 + 0.08 * Math.sqrt(seg))) return null;
		if (r > R * 0.66) return seg < 0.25 ? G_GOLD_DK : G_SEG;
		if (Math.hypot(x, Math.abs(y) - 1.2) < 0.55) return G_EYE;
		if (Math.abs(x) < 0.4) return G_GOLD;
		return null;
	},
	tsubaReach: 3.5,
	hamon: (q, _Lb, wB) => wB * (0.1 + 0.16 * Math.abs(Math.sin((q / (wB * 0.85)) * Math.PI))), // gunome: rounded bumps
	kissaki: 0.08,
	taper: 0.2,
};

// Tobimune (飛宗): black all over, even the blade; a tsuba of two furled wings
const T_BLACK: Mat = [[38, 38, 44], 27, 2];
const T_FEATHER: Mat = [[54, 54, 66], 28, 2, "%&8#"];
// a pewter rim round each feather oval, so the black wings still read on the black page
const T_RIM: Mat = [[118, 120, 138], 28, 2];
export const TOBIMUNE: BladeProfile = {
	slender: 14,
	tsukaHalf: 0.54,
	sori: 0.034,
	cuts: [0.022, 0.275, 0.29, 0.326, 0.346],
	wraps: 8.5,
	kashira: T_BLACK,
	ito: [[20, 20, 24], 27, 0],
	diamond: [[58, 58, 66], 28, 0],
	fuchi: T_BLACK,
	habaki: [[46, 46, 52], 28, 2],
	steel: [[54, 56, 68], 27, 1],
	spine: [[22, 22, 26], 28, 1],
	edge: [[132, 136, 154], 28, 1],
	edgeGlyph: "~",
	tsuba: (u, v, hT) => {
		const x = u / (hT * 1.7);
		const y = Math.abs(v) / (hT * 1.7);
		// a collar round the blade, then on each side a big oval, three smaller ovals sweeping back towards the hilt, and a thin limb
		if (Math.abs(x) < 0.32 && y < 1.15) return T_BLACK;
		const ovals: ReadonlyArray<readonly [number, number, number, number]> = [
			[0.05, 1.6, 0.66, 0.6],
			[-0.62, 2.38, 0.46, 0.44],
			[-1.2, 2.95, 0.38, 0.37],
			[-1.72, 3.4, 0.31, 0.3],
		];
		for (const [cu, cv, ru, rv] of ovals) {
			const d = ellR(x, y, cu, cv, ru, rv);
			if (d <= 1) return d > RIM_IN ? T_RIM : T_FEATHER;
		}
		// the limb: a thin stroke from the last oval on back along the hilt
		const lx = x + 2.0;
		if (lx < 0 && lx > -1.0 && Math.abs(y - (3.62 - lx * 0.25)) < 0.14) return T_RIM;
		return null;
	},
	tsubaReach: 7.2,
	hamon: (q, _Lb, wB) => wB * (0.18 + 0.1 * Math.sin(q * 0.11) + 0.06 * Math.sin(q * 0.37)),
	kissaki: 0.075,
	taper: 0.18,
};

// Koyoi (枯夜): a curved tanto, half the length; light fittings; a one-sided tsuba of ovals ending in a prong
const K_PALE: Mat = [[208, 206, 198], 28, 2];
const K_PALE_DK: Mat = [[150, 148, 144], 28, 2, "%&8"];
const K_PALE_RIM: Mat = [[124, 122, 120], 28, 2];
export const KOYOI: BladeProfile = {
	slender: 7.4,
	tsukaHalf: 0.5,
	sori: 0.03,
	cuts: [0.035, 0.36, 0.38, 0.42, 0.45],
	wraps: 5,
	kashira: K_PALE,
	ito: [[40, 36, 50], 27, 0],
	diamond: [[222, 218, 206], 26, 0],
	fuchi: K_PALE,
	habaki: [[228, 226, 218], 28, 2],
	steel: [[158, 164, 178], 23, 1],
	spine: SPINE,
	edge: EDGE,
	edgeGlyph: "^",
	tsuba: (u, v, hT) => {
		const x = u / (hT * 2.3);
		const y = v / (hT * 2.3);
		if (Math.abs(x) < 0.26 && Math.abs(y) < 0.72) return K_PALE;
		// only on the back side: ovals reaching out and a little forward, ending in a sharp prong
		if (y > 0) return null;
		const w = -y;
		const ovals: ReadonlyArray<readonly [number, number, number, number, Mat]> = [
			[0, 1.35, 0.58, 0.52, K_PALE],
			[0.75, 2.25, 0.48, 0.44, K_PALE_DK],
			[1.5, 3.0, 0.4, 0.38, K_PALE],
		];
		for (const [cu, cv, ru, rv, m] of ovals) {
			const d = ellR(x, w, cu, cv, ru, rv);
			if (d <= 1) return d > 0.78 ? K_PALE_RIM : m;
		}
		// the prong: a spike tapering from the last oval, pointing forward and out
		const k = (w - 3.2) / 1.3;
		if (k > 0 && k < 1 && Math.abs(x - (1.75 + k * 1.1)) < 0.34 * (1 - k)) return K_PALE;
		return null;
	},
	tsubaReach: 10.5,
	hamon: (q, _Lb, wB) => wB * (0.12 + 0.07 * Math.sin(q * 0.09) + 0.06 * Math.abs(Math.sin(q * 0.23))), // small midare
	kissaki: 0.13,
	taper: 0.22,
};

// Cloud Gouger / Kuregumo (刳雲): white ito over black samegawa, black kashira and fuchi, a tsuba of two clouds
const C_BLACK: Mat = [[30, 30, 34], 27, 2];
const C_CLOUD: Mat = [[188, 192, 200], 28, 2];
const C_CLOUD_DK: Mat = [[132, 136, 146], 28, 2, "%&@"];
export const KUREGUMO: BladeProfile = {
	slender: 14,
	tsukaHalf: 0.54,
	sori: 0.03,
	cuts: [0.022, 0.275, 0.29, 0.33, 0.35],
	wraps: 8.5,
	kashira: C_BLACK,
	ito: [[226, 226, 220], 24, 0],
	diamond: [[28, 28, 32], 28, 0],
	fuchi: C_BLACK,
	habaki: [[196, 200, 208], 28, 2],
	steel: STEEL,
	spine: SPINE,
	edge: EDGE,
	edgeGlyph: "~",
	tsuba: (u, v, hT) => {
		const x = u / (hT * 1.2);
		const y = v / (hT * 1.65);
		const ay = Math.abs(y);
		// the collar round the blade
		if (Math.abs(x) < 0.45 && ay < 0.9) return C_CLOUD;
		// two thin segments joining each cloud to the collar
		if (ay >= 0.9 && ay < 1.6 && Math.abs(Math.abs(x) - 0.55) < 0.2) return C_CLOUD_DK;
		// each half a cloud: a cluster of round puffs, split from the other by a thin gap through the blade
		const puffs: ReadonlyArray<readonly [number, number, number]> = [
			[0, 2.15, 0.62],
			[-0.85, 1.95, 0.5],
			[0.85, 1.95, 0.5],
			[-0.45, 2.65, 0.45],
			[0.5, 2.6, 0.42],
		];
		for (const [px, py, pr] of puffs) {
			const d = Math.hypot(x - px, ay - py);
			if (d < pr) return d > pr * 0.62 ? C_CLOUD : C_CLOUD_DK;
		}
		return null;
	},
	tsubaReach: 5.6,
	hamon: (q, _Lb, wB) => wB * (0.1 + 0.15 * Math.max(0, Math.sin(q * 0.07)) ** 0.6 + 0.04 * Math.sin(q * 0.31)), // billowing, cloud-like
	kissaki: 0.075,
	taper: 0.18,
};
