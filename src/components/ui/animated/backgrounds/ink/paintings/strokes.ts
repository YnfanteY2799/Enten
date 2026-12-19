/**
 * Brush-stroke planner: turns a finished picture into ordered brush strokes the fluid replays.
 * Painterly rendering with curved strokes of several sizes (after Hertzmann 1998): broad washes first,
 * then finer strokes only where the canvas still differs from the picture, each stroke following the
 * picture's contours. Runs in slices so it never blocks a frame.
 */

/** Floats per stroke segment: x0, y0, x1, y1 (uv, y up), r0, r1 (radius, fraction of height), r, g, b, t, wet, seed. */
export const SEGMENT_STRIDE = 12;

export type StrokePlan = {
	/** Segments sorted by `t`, the 0..1 draw clock. */
	segments: Float32Array;
	count: number;
};

type Pass = {
	/** Brush radius in working pixels. */
	radius: number;
	/** Mean RGB error (0..3) a cell needs before it gets a stroke. */
	threshold: number;
	/** Draw-clock window this pass is laid in. */
	from: number;
	to: number;
	/** Blur of the reference this pass matches, in working pixels. */
	blur: number;
	maxLength: number;
	/** How much water the stroke carries: washes bleed, details hold. */
	wet: number;
};

const WORK_LONG_EDGE = 800;
const PASSES: ReadonlyArray<Pass> = [
	{ radius: 22, threshold: -1, from: 0, to: 0.3, blur: 14, maxLength: 10, wet: 1 },
	{ radius: 11, threshold: 0.1, from: 0.12, to: 0.5, blur: 7, maxLength: 12, wet: 0.8 },
	{ radius: 5.5, threshold: 0.08, from: 0.25, to: 0.72, blur: 3, maxLength: 14, wet: 0.55 },
	{ radius: 2.8, threshold: 0.07, from: 0.38, to: 0.86, blur: 1.2, maxLength: 16, wet: 0.35 },
	{ radius: 1.5, threshold: 0.06, from: 0.5, to: 0.95, blur: 0, maxLength: 16, wet: 0.2 },
	{ radius: 1, threshold: 0.08, from: 0.6, to: 1, blur: 0, maxLength: 20, wet: 0.12 },
];

/** Separable box blur of a 3-channel float image, in place. */
function boxBlur(img: Float32Array, w: number, h: number, radius: number): Float32Array {
	const r = Math.max(0, Math.round(radius));
	if (r === 0) return img;
	const out = new Float32Array(img.length);
	const tmp = new Float32Array(img.length);
	const span = 2 * r + 1;
	for (let y = 0; y < h; y++) {
		for (let c = 0; c < 3; c++) {
			let sum = 0;
			for (let x = -r; x <= r; x++) sum += img[(y * w + Math.min(w - 1, Math.max(0, x))) * 3 + c] ?? 0;
			for (let x = 0; x < w; x++) {
				tmp[(y * w + x) * 3 + c] = sum / span;
				sum += (img[(y * w + Math.min(w - 1, x + r + 1)) * 3 + c] ?? 0) - (img[(y * w + Math.max(0, x - r)) * 3 + c] ?? 0);
			}
		}
	}
	for (let x = 0; x < w; x++) {
		for (let c = 0; c < 3; c++) {
			let sum = 0;
			for (let y = -r; y <= r; y++) sum += tmp[(Math.min(h - 1, Math.max(0, y)) * w + x) * 3 + c] ?? 0;
			for (let y = 0; y < h; y++) {
				out[(y * w + x) * 3 + c] = sum / span;
				sum += (tmp[(Math.min(h - 1, y + r + 1) * w + x) * 3 + c] ?? 0) - (tmp[(Math.max(0, y - r) * w + x) * 3 + c] ?? 0);
			}
		}
	}
	return out;
}

/** Plan the strokes for an RGBA picture whose alpha is the draw-clock order. Yields between slices. */
export function* planStrokes(pixels: Uint8Array, width: number, height: number, seed = 1): Generator<void, StrokePlan, void> {
	// Working copy: box-downsampled so the planner cost does not grow with the screen.
	const k = Math.max(1, Math.ceil(Math.max(width, height) / WORK_LONG_EDGE));
	const w = Math.max(8, Math.floor(width / k));
	const h = Math.max(8, Math.floor(height / k));
	const ref = new Float32Array(w * h * 3);
	const order = new Float32Array(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			let r = 0;
			let g = 0;
			let b = 0;
			let o = 0;
			for (let dy = 0; dy < k; dy++) {
				for (let dx = 0; dx < k; dx++) {
					const i = ((y * k + dy) * width + x * k + dx) * 4;
					r += pixels[i] ?? 0;
					g += pixels[i + 1] ?? 0;
					b += pixels[i + 2] ?? 0;
					o += pixels[i + 3] ?? 0;
				}
			}
			const n = 255 * k * k;
			const j = y * w + x;
			ref[j * 3] = r / n;
			ref[j * 3 + 1] = g / n;
			ref[j * 3 + 2] = b / n;
			order[j] = o / n;
		}
		if (y % 64 === 0) yield;
	}
	yield;

	const canvas = new Float32Array(w * h * 3).fill(-4);
	// Growable segment store: plain number arrays would cost ~8x the memory on a busy screen.
	let out = new Float32Array(SEGMENT_STRIDE * 65536);
	let used = 0;
	const push = (...v: Array<number>): void => {
		if (used + v.length > out.length) {
			const grown = new Float32Array(out.length * 2);
			grown.set(out);
			out = grown;
		}
		out.set(v, used);
		used += v.length;
	};
	let rng = (seed * 2654435761) >>> 0;
	const rand = (): number => {
		rng = (rng + 0x6d2b79f5) >>> 0;
		let t = rng;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};

	for (const pass of PASSES) {
		const src = boxBlur(ref, w, h, pass.blur);
		yield;
		const lum = new Float32Array(w * h);
		for (let i = 0; i < w * h; i++) lum[i] = 0.3 * (src[i * 3] ?? 0) + 0.59 * (src[i * 3 + 1] ?? 0) + 0.11 * (src[i * 3 + 2] ?? 0);
		const at = (x: number, y: number): number => Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)));
		const diff = (a: Float32Array, b: Float32Array | ReadonlyArray<number>, i: number, j = i): number =>
			Math.abs((a[i * 3] ?? 0) - (b[j * 3] ?? 0)) + Math.abs((a[i * 3 + 1] ?? 0) - (b[j * 3 + 1] ?? 0)) + Math.abs((a[i * 3 + 2] ?? 0) - (b[j * 3 + 2] ?? 0));
		const R = pass.radius;
		const step = Math.max(2, Math.round(R));
		// Visit grid cells in random order so no stroke direction dominates.
		const cells: Array<number> = [];
		for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) cells.push(y * w + x);
		for (let i = cells.length - 1; i > 0; i--) {
			const j = Math.floor(rand() * (i + 1));
			const t = cells[i] ?? 0;
			cells[i] = cells[j] ?? 0;
			cells[j] = t;
		}
		let work = 0;
		let visited = 0;
		for (const cell of cells) {
			if (++visited % 3000 === 0) yield;
			const cx = cell % w;
			const cy = Math.floor(cell / w);
			let err = 0;
			let worst = -1;
			let worstAt = cell;
			let n = 0;
			for (let y = cy; y < Math.min(h, cy + step); y++) {
				for (let x = cx; x < Math.min(w, cx + step); x++) {
					const i = y * w + x;
					const e = diff(canvas, src, i);
					err += e;
					n++;
					if (e > worst) {
						worst = e;
						worstAt = i;
					}
				}
			}
			if (n === 0 || err / n <= pass.threshold) continue;
			if (pass.threshold < 0) worstAt = Math.min(h - 1, cy + (step >> 1)) * w + Math.min(w - 1, cx + (step >> 1));
			// Trace a curved stroke along the contour (perpendicular to the luminance gradient).
			const color = [src[worstAt * 3] ?? 0, src[worstAt * 3 + 1] ?? 0, src[worstAt * 3 + 2] ?? 0];
			let x = worstAt % w;
			let y = Math.floor(worstAt / w);
			const pts: Array<number> = [x, y];
			let pdx = 0;
			let pdy = 0;
			for (let s = 1; s < pass.maxLength; s++) {
				const i = at(x, y);
				if (s > 2 && diff(src, canvas, i) < diff(src, color, i, 0)) break;
				const gx = (lum[at(x + 1, y)] ?? 0) - (lum[at(x - 1, y)] ?? 0);
				const gy = (lum[at(x, y + 1)] ?? 0) - (lum[at(x, y - 1)] ?? 0);
				let dx = -gy;
				let dy = gx;
				const len = Math.hypot(dx, dy);
				if (len < 1e-3) {
					// Flat wash: keep going the way the brush was moving, or sweep sideways.
					if (pdx === 0 && pdy === 0) {
						const a = (rand() - 0.5) * 0.8;
						dx = Math.cos(a);
						dy = Math.sin(a);
					} else {
						dx = pdx;
						dy = pdy;
					}
				} else {
					dx /= len;
					dy /= len;
				}
				if (pdx * dx + pdy * dy < 0) {
					dx = -dx;
					dy = -dy;
				}
				dx = 0.6 * dx + 0.4 * pdx;
				dy = 0.6 * dy + 0.4 * pdy;
				const d = Math.hypot(dx, dy) || 1;
				dx /= d;
				dy /= d;
				x += dx * R;
				y += dy * R;
				if (x < -R || y < -R || x > w + R || y > h + R) break;
				pts.push(x, y);
				pdx = dx;
				pdy = dy;
			}
			// Lay it on the working canvas so later strokes only correct what is still off.
			const segs = Math.max(1, pts.length / 2 - 1);
			for (let p = 0; p < segs; p++) {
				const x0 = pts[p * 2] ?? 0;
				const y0 = pts[p * 2 + 1] ?? 0;
				const x1 = pts[Math.min(pts.length - 2, p * 2 + 2)] ?? x0;
				const y1 = pts[Math.min(pts.length - 1, p * 2 + 3)] ?? y0;
				const vx = x1 - x0;
				const vy = y1 - y0;
				const vv = vx * vx + vy * vy || 1;
				for (let py = Math.max(0, Math.floor(Math.min(y0, y1) - R)); py <= Math.min(h - 1, Math.ceil(Math.max(y0, y1) + R)); py++) {
					for (let px = Math.max(0, Math.floor(Math.min(x0, x1) - R)); px <= Math.min(w - 1, Math.ceil(Math.max(x0, x1) + R)); px++) {
						const u = Math.min(1, Math.max(0, ((px - x0) * vx + (py - y0) * vy) / vv));
						const ex = px - (x0 + u * vx);
						const ey = py - (y0 + u * vy);
						if (ex * ex + ey * ey > R * R) continue;
						const i = (py * w + px) * 3;
						canvas[i] = color[0] ?? 0;
						canvas[i + 1] = color[1] ?? 0;
						canvas[i + 2] = color[2] ?? 0;
						work++;
					}
				}
			}
			// Timing: each pass sweeps in the painting's own order; a stroke takes a moment to travel.
			const when = order[at(pts[0] ?? 0, pts[1] ?? 0)] ?? 0;
			const dur = 0.004 + 0.0015 * segs;
			const t0 = pass.from + (pass.to - pass.from - dur) * Math.min(1, Math.max(0, when + (rand() - 0.5) * 0.04));
			const strokeSeed = rand();
			for (let p = 0; p < segs; p++) {
				const x0 = pts[p * 2] ?? 0;
				const y0 = pts[p * 2 + 1] ?? 0;
				const x1 = pts[Math.min(pts.length - 2, p * 2 + 2)] ?? x0;
				const y1 = pts[Math.min(pts.length - 1, p * 2 + 3)] ?? y0;
				// Pressure: the tip lands light, swells, and lifts off thinner.
				const u0 = p / segs;
				const u1 = (p + 1) / segs;
				const press = (u: number): number => (R * (0.55 + 0.45 * Math.sin(Math.min(1, u * 1.6 + 0.15) * Math.PI * 0.5 + (u > 0.7 ? (u - 0.7) * 2 : 0)))) / h;
				push(x0 / w, 1 - y0 / h, x1 / w, 1 - y1 / h, press(u0), press(u1), color[0] ?? 0, color[1] ?? 0, color[2] ?? 0, t0 + dur * u0, pass.wet, strokeSeed);
			}
			if (work > 60000) {
				work = 0;
				yield;
			}
		}
		yield;
	}

	// Sort segments by the draw clock so the replay can walk them with one cursor.
	const count = used / SEGMENT_STRIDE;
	const idx = new Uint32Array(count);
	for (let i = 0; i < count; i++) idx[i] = i;
	idx.sort((a, b) => (out[a * SEGMENT_STRIDE + 9] ?? 0) - (out[b * SEGMENT_STRIDE + 9] ?? 0));
	yield;
	const segments = new Float32Array(count * SEGMENT_STRIDE);
	for (let i = 0; i < count; i++) {
		const s = (idx[i] ?? 0) * SEGMENT_STRIDE;
		for (let c = 0; c < SEGMENT_STRIDE; c++) segments[i * SEGMENT_STRIDE + c] = out[s + c] ?? 0;
	}
	return { segments, count };
}

/** Run a plan to completion outside a frame loop (tests and the still view). */
export function planNow(pixels: Uint8Array, width: number, height: number, seed = 1): StrokePlan {
	const run = planStrokes(pixels, width, height, seed);
	for (;;) {
		const next = run.next();
		if (next.done) return next.value;
	}
}
