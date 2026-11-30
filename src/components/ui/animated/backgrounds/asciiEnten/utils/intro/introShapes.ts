/**
 * The reveal shapes of the opening animation (intro.ts). Each one measures how far a point is from where the reveal
 * starts (`dist`; the reveal front is at `dist === R`), and draws the wave glyphs along that front (`trace`).
 */

export const SQUASH = 0.62;

/** one glyph of a front: where, the direction of the line there, its strength 0..1 */
export type Emit = (x: number, y: number, tx: number, ty: number, a: number) => void;

export type ShapeKind = "ellipse" | "line" | "spiral" | "band";

export interface Shape {
	kind: ShapeKind;
	/** the front's last position: every point is behind it */
	Rmax: number;
	/** seconds of the intro (the front's waves drift with it) */
	t: number;
	dist: (x: number, y: number) => number;
	/** the front's glyphs at `R` (strength `a`), cell width `cw`; null when the style draws its own (overlay) */
	trace: ((R: number, a: number, emit: Emit, cw: number) => void) | null;
	/** line: the unit direction the front travels, and where a fish riding in comes from */
	n: [number, number];
	/** band: the brush stroke's centre line */
	yc: (x: number) => number;
}

const ringBreak = (ang: number, t: number, q: number) => 0.62 + 0.38 * Math.sin(ang * 9 + t * 1.3 + q) * Math.sin(ang * 4 - t * 0.7);

/** `p`: four random numbers in 0..1 that this run keeps (so a rebuilt engine draws the same shape) */
export function makeShape(kind: ShapeKind, W: number, H: number, p: ReadonlyArray<number>): Shape {
	const cx = W / 2;
	const cy = H / 2;
	const S: Shape = { kind, Rmax: 1, t: 0, dist: () => 0, trace: null, n: [1, 0], yc: () => cy };
	const eMax = Math.hypot(W / 2, H / 2 / SQUASH) + 40;
	if (kind === "ellipse") {
		S.Rmax = eMax;
		S.dist = (x, y) => Math.hypot(x - cx, (y - cy) / SQUASH);
		S.trace = (R, a, emit, cw) => {
			for (let q = 0; q < 3; q++) {
				const Rq = R - q * 24;
				if (Rq < 6) break;
				const aq = a * (1 - q * 0.32);
				const n = Math.max(16, Math.ceil((Math.PI * Rq * (1 + SQUASH)) / (cw * 0.6)));
				for (let s = 0; s < n; s++) {
					const ang = (s / n) * Math.PI * 2;
					emit(cx + Math.cos(ang) * Rq, cy + Math.sin(ang) * Rq * SQUASH, -Math.sin(ang), SQUASH * Math.cos(ang), aq * ringBreak(ang, S.t, q));
				}
			}
		};
	} else if (kind === "line") {
		// a tide: a wavy front that sweeps across the view (from the left or the right, a little tilted)
		const th = (p[0] - 0.5) * 0.5;
		const dir = p[1] < 0.5 ? 1 : -1;
		const nx = dir * Math.cos(th);
		const ny = Math.sin(th);
		const L = Math.abs(W * nx) + Math.abs(H * ny);
		S.n = [nx, ny];
		S.Rmax = L + 100;
		const wob = (y: number) => 26 * Math.sin(y * 0.012 + S.t * 1.3) + 12 * Math.sin(y * 0.031 - S.t * 2.1);
		S.dist = (x, y) => (x - cx) * nx + (y - cy) * ny + L / 2 + wob(y);
		S.trace = (R, a, emit, cw) => {
			const tx = -ny;
			const ty = nx;
			const span = Math.hypot(W, H) / 2 + 60;
			for (let q = 0; q < 3; q++) {
				const Rq = R - q * 30;
				if (Rq < -40) break;
				const aq = a * (1 - q * 0.28);
				for (let s = -span; s <= span; s += cw * 0.65) {
					const py0 = cy + ty * s + ny * (Rq - L / 2);
					const off = Rq - L / 2 - wob(py0);
					const px = cx + tx * s + nx * off;
					const py = cy + ty * s + ny * off;
					if (px < -20 || py < -20 || px > W + 20 || py > H + 20) continue;
					emit(px, py, tx, ty + 0.35 * Math.cos(py * 0.012 + S.t * 1.3), aq * ringBreak(s * 0.02, S.t, q));
				}
			}
		};
	} else if (kind === "spiral") {
		// a whirlpool: the front is wavy in angle, bending into three spiral arms
		S.Rmax = eMax * 1.4;
		S.dist = (x, y) => {
			const ex = x - cx;
			const ey = (y - cy) / SQUASH;
			const e = Math.hypot(ex, ey);
			return e * (1 + 0.3 * Math.sin(3 * Math.atan2(ey, ex) + (5 * e) / eMax - S.t * 1.6));
		};
		S.trace = (R, a, emit, cw) => {
			const k = 4 / eMax;
			for (let arm = 0; arm < 3; arm++) {
				for (let r = 8; r <= R; r += cw * 0.8) {
					const th = (arm * Math.PI * 2) / 3 - k * r + S.t * 1.2;
					const c = Math.cos(th);
					const s = Math.sin(th);
					// along the arm: d/dr of (r cos, r sin * squash)
					const fade = Math.min(1, r / 90) * (1 - 0.45 * Math.min(1, r / R));
					emit(cx + r * c, cy + r * s * SQUASH, c + r * s * k, SQUASH * (s - r * c * k), a * fade * (0.7 + 0.3 * Math.sin(r * 0.05 - S.t * 3 + arm)));
				}
			}
		};
	} else {
		// a brush stroke across the view, a little rising: the cut
		const y0 = H * (0.47 + p[0] * 0.06);
		const slope = -0.05 + (p[1] - 0.5) * 0.04;
		S.yc = (x) => y0 + slope * (x - cx) + 5 * Math.sin(x * 0.011 + p[2] * 6) + 3 * Math.sin(x * 0.037 + p[3] * 6);
		S.Rmax = Math.max(y0 + Math.abs(slope) * cx, H - y0 + Math.abs(slope) * cx) + 80;
		S.dist = (x, y) => Math.abs(y - S.yc(x));
	}
	return S;
}
