import { fbm, noise1, range, type Rng } from "./noise.ts";
import { rgba, vary } from "./palette.ts";

import type { PaintLayer, Trace, Vec } from "./types.ts";

type Style = string | CanvasGradient | CanvasPattern;

/** Design space to output pixels, cover-framed around a focus point. */
export type Frame = { scale: number; offsetX: number; offsetY: number; outW: number; outH: number };

/**
 * Paints into two canvases at once: `color` holds the picture, `order` holds when each pixel gets painted (0..1 as grey).
 * Every fill marks the order canvas with the current layer's sweep, so the reveal follows the painter's hand.
 */
export class Brush {
	readonly color: CanvasRenderingContext2D;
	readonly order: CanvasRenderingContext2D;
	readonly rng: Rng;
	readonly frame: Frame;
	readonly traces: Array<Trace> = [];
	private layer: PaintLayer | null = null;
	private orderStyle: Style = "#000";

	constructor(color: CanvasRenderingContext2D, order: CanvasRenderingContext2D, rng: Rng, frame: Frame) {
		this.color = color;
		this.order = order;
		this.rng = rng;
		this.frame = frame;
		const { scale, offsetX, offsetY } = frame;
		color.setTransform(scale, 0, 0, scale, offsetX, offsetY);
		order.setTransform(scale, 0, 0, scale, offsetX, offsetY);
		color.lineCap = "round";
		color.lineJoin = "round";
		order.lineCap = "round";
		order.lineJoin = "round";
	}

	begin(layer: PaintLayer): void {
		this.layer = layer;
		const g = this.order.createLinearGradient(layer.from[0], layer.from[1], layer.to[0], layer.to[1]);
		g.addColorStop(0, grey(layer.at));
		g.addColorStop(1, grey(layer.at + layer.span));
		this.orderStyle = g;
	}

	/** Draw-clock time at a design point for the current layer. */
	timeAt(p: Vec): number {
		const layer = this.layer;
		if (!layer) return 0;
		const dx = layer.to[0] - layer.from[0];
		const dy = layer.to[1] - layer.from[1];
		const len = dx * dx + dy * dy || 1;
		const u = Math.min(1, Math.max(0, ((p[0] - layer.from[0]) * dx + (p[1] - layer.from[1]) * dy) / len));
		return layer.at + layer.span * u;
	}

	fill(path: Path2D, style: Style, alpha = 1, mark = true, rule: CanvasFillRule = "nonzero"): void {
		const c = this.color;
		c.globalAlpha = alpha;
		c.fillStyle = style;
		c.fill(path, rule);
		c.globalAlpha = 1;
		if (!mark) return;
		this.order.fillStyle = this.orderStyle;
		this.order.fill(path, rule);
	}

	stroke(path: Path2D, style: Style, width: number, alpha = 1, mark = true): void {
		const c = this.color;
		c.globalAlpha = alpha;
		c.strokeStyle = style;
		c.lineWidth = width;
		c.stroke(path);
		c.globalAlpha = 1;
		if (!mark) return;
		this.order.strokeStyle = this.orderStyle;
		this.order.lineWidth = width;
		this.order.stroke(path);
	}

	/** Remember a stroke so the fluid painter can drag ink along it. */
	trace(points: ReadonlyArray<Vec>, width: number): void {
		const { scale, offsetX, offsetY, outW, outH } = this.frame;
		const step = Math.max(1, Math.floor(points.length / 24));
		const out: Trace["points"] = [];
		for (let i = 0; i < points.length; i += step) {
			const p = points[i];
			if (!p) continue;
			const x = (p[0] * scale + offsetX) / outW;
			const y = 1 - (p[1] * scale + offsetY) / outH;
			if (x < -0.05 || x > 1.05 || y < -0.05 || y > 1.05) continue;
			out.push({ x, y, t: this.timeAt(p) });
		}
		if (out.length > 1) this.traces.push({ points: out, width: (width * scale) / Math.max(outW, outH) });
	}
}

function grey(t: number): string {
	const v = Math.round(Math.min(1, Math.max(0, t)) * 255);
	return `rgb(${v},${v},${v})`;
}

/** Catmull-Rom through hand-placed control points. */
export function smooth(points: ReadonlyArray<Vec>, samples = 10): Array<Vec> {
	const out: Array<Vec> = [];
	const n = points.length;
	const at = (i: number): Vec => points[Math.max(0, Math.min(n - 1, i))] ?? [0, 0];
	for (let i = 0; i < n - 1; i++) {
		const p0 = at(i - 1);
		const p1 = at(i);
		const p2 = at(i + 1);
		const p3 = at(i + 2);
		for (let s = 0; s < samples; s++) {
			const t = s / samples;
			const t2 = t * t;
			const t3 = t2 * t;
			const f = (a: number, b: number, c: number, d: number): number =>
				0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
			out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
		}
	}
	out.push(at(n - 1));
	return out;
}

export function linePath(points: ReadonlyArray<Vec>, close = false): Path2D {
	const path = new Path2D();
	for (const [i, p] of points.entries()) {
		if (i === 0) path.moveTo(p[0], p[1]);
		else path.lineTo(p[0], p[1]);
	}
	if (close) path.closePath();
	return path;
}

/** Irregular closed blob, the base shape for rocks, clouds and moss dots. */
export function blob(cx: number, cy: number, rx: number, ry: number, rough: number, seed: number, n = 28): Path2D {
	const pts: Array<Vec> = [];
	for (let i = 0; i < n; i++) {
		const a = (i / n) * Math.PI * 2;
		const k = 1 + (noise1(i * 0.7 + seed * 3.1, seed) - 0.5) * 2 * rough;
		pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
	}
	return linePath(pts, true);
}

/** Left and right edges of a centreline with a width that tapers from `w0` to `w1`. */
export function ribbon(points: ReadonlyArray<Vec>, w0: number, w1: number, wobble: number, seed: number): { left: Array<Vec>; right: Array<Vec> } {
	const left: Array<Vec> = [];
	const right: Array<Vec> = [];
	const n = points.length;
	for (let i = 0; i < n; i++) {
		const p = points[i] ?? [0, 0];
		const a = points[Math.max(0, i - 1)] ?? p;
		const b = points[Math.min(n - 1, i + 1)] ?? p;
		const dx = b[0] - a[0];
		const dy = b[1] - a[1];
		const len = Math.hypot(dx, dy) || 1;
		const nx = -dy / len;
		const ny = dx / len;
		const u = n > 1 ? i / (n - 1) : 0;
		const w = (w0 + (w1 - w0) * u) * 0.5;
		const wl = w * (1 + (noise1(u * 9 + seed, seed) - 0.5) * wobble);
		const wr = w * (1 + (noise1(u * 9 + seed + 40, seed) - 0.5) * wobble);
		left.push([p[0] + nx * wl, p[1] + ny * wl]);
		right.push([p[0] - nx * wr, p[1] - ny * wr]);
	}
	return { left, right };
}

export function ribbonPath(edges: { left: Array<Vec>; right: Array<Vec> }): Path2D {
	return linePath([...edges.left, ...[...edges.right].reverse()], true);
}

export type LimbStyle = {
	fill: string;
	dark: string;
	light?: string;
	streaks?: number;
	outline?: number;
	wobble?: number;
};

/** Trunk or branch: tapered body, bark streaks along the grain, and a broken ink contour. */
export function limb(brush: Brush, control: ReadonlyArray<Vec>, w0: number, w1: number, style: LimbStyle): Array<Vec> {
	const rng = brush.rng;
	const seed = Math.floor(rng() * 1000);
	const pts = smooth(control, 12);
	const edges = ribbon(pts, w0, w1, style.wobble ?? 0.35, seed);
	const body = ribbonPath(edges);
	brush.fill(body, style.fill);
	const streaks = style.streaks ?? Math.round(Math.max(w0, w1) / 6);
	for (let k = 0; k < streaks; k++) {
		const f = range(rng, -0.42, 0.42);
		const start = Math.floor(rng() * pts.length * 0.6);
		const end = Math.min(pts.length, start + Math.floor(range(rng, 0.2, 0.7) * pts.length));
		const line: Array<Vec> = [];
		for (let i = start; i < end; i++) {
			const l = edges.left[i];
			const r = edges.right[i];
			if (!l || !r) continue;
			const g = f + (noise1(i * 0.15, seed + k) - 0.5) * 0.12;
			line.push([(l[0] + r[0]) / 2 + (l[0] - r[0]) * g, (l[1] + r[1]) / 2 + (l[1] - r[1]) * g]);
		}
		const u = start / pts.length;
		const w = (w0 + (w1 - w0) * u) * range(rng, 0.04, 0.16);
		const light = style.light && rng() < 0.45;
		brush.stroke(linePath(line), vary(light ? (style.light ?? style.dark) : style.dark, rng, 0.1), Math.max(0.6, w), range(rng, 0.25, 0.6), false);
	}
	const ow = style.outline ?? Math.max(1.1, Math.max(w0, w1) * 0.05);
	for (const edge of [edges.left, edges.right]) {
		let i = 0;
		while (i < edge.length - 2) {
			const len = Math.floor(range(rng, 6, 30));
			const seg = edge.slice(i, i + len + 1);
			brush.stroke(linePath(seg), style.dark, ow * range(rng, 0.6, 1.3), range(rng, 0.7, 0.95));
			i += len + (rng() < 0.25 ? Math.floor(range(rng, 1, 4)) : 0);
		}
	}
	brush.trace(pts, (w0 + w1) / 2);
	return pts;
}

/** Gold leaf laid in squares: each square is a slightly different tone and the seams catch a darker line. */
export function goldLeaf(brush: Brush, x: number, y: number, w: number, h: number, size: number, tones: { light: string; base: string; deep: string }): void {
	const rng = brush.rng;
	const c = brush.color;
	const base = c.createLinearGradient(x, y, x + w * 0.3, y + h);
	base.addColorStop(0, tones.light);
	base.addColorStop(0.55, tones.base);
	base.addColorStop(1, tones.deep);
	const all = new Path2D();
	all.rect(x, y, w, h);
	brush.fill(all, base);
	for (let gy = y; gy < y + h; gy += size) {
		const shift = rng() < 0.5 ? 0 : size * range(rng, 0.2, 0.5);
		for (let gx = x - shift; gx < x + w; gx += size) {
			const sq = new Path2D();
			sq.rect(gx, gy, size, size);
			const tone = fbm(gx * 0.004, gy * 0.004, 7);
			brush.fill(sq, rng() < 0.5 ? tones.light : tones.deep, 0.05 + tone * 0.18 * rng(), false);
			brush.stroke(sq, tones.deep, 0.7, 0.1 + rng() * 0.1, false);
		}
	}
}

/** Sunago: metal dust sprinkled through a clip path, denser toward `denseAt`. */
export function sprinkle(brush: Brush, clip: Path2D | null, x: number, y: number, w: number, h: number, count: number, color: string, size: number): void {
	const rng = brush.rng;
	const c = brush.color;
	c.save();
	if (clip) c.clip(clip);
	c.fillStyle = color;
	for (let i = 0; i < count; i++) {
		const px = x + rng() * w;
		const py = y + rng() * h;
		const s = size * range(rng, 0.4, 1.4);
		c.globalAlpha = range(rng, 0.35, 0.95);
		c.fillRect(px, py, s, s * range(rng, 0.6, 1.2));
	}
	c.globalAlpha = 1;
	c.restore();
}

/** Short fibres and speckles so washes sit in paper or silk instead of on glass. */
export function grain(brush: Brush, x: number, y: number, w: number, h: number, count: number, color: string, alpha: number): void {
	const rng = brush.rng;
	const c = brush.color;
	c.strokeStyle = color;
	c.lineWidth = 0.6;
	for (let i = 0; i < count; i++) {
		const px = x + rng() * w;
		const py = y + rng() * h;
		const a = rng() * Math.PI;
		const l = range(rng, 1, 6);
		c.globalAlpha = alpha * rng();
		c.beginPath();
		c.moveTo(px, py);
		c.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
		c.stroke();
	}
	c.globalAlpha = 1;
}

/** Soft-edged wash: the same shape stacked a few times, slightly offset, at low alpha. */
export function wash(brush: Brush, shape: (dx: number, dy: number, grow: number) => Path2D, color: string, alpha: number, layers = 5, mark = true): void {
	const rng = brush.rng;
	for (let i = 0; i < layers; i++) {
		const g = 1 - i / layers;
		brush.fill(shape(range(rng, -4, 4), range(rng, -4, 4), g), color, alpha, mark && i === 0);
	}
}

export function shade(hex: string, alpha: number): string {
	return rgba(hex, alpha);
}

/**
 * Dry brush: the stroke is a bundle of bristle lines across its width, each dropping out where the brush runs dry.
 * `dryness` 0 gives a full stroke, 1 a ragged scratch.
 */
export function dryStroke(brush: Brush, points: ReadonlyArray<Vec>, w0: number, w1: number, color: string, alpha: number, dryness = 0.4, mark = false): void {
	const rng = brush.rng;
	const seed = Math.floor(rng() * 1000);
	const pts = points.length > 3 ? points : smooth(points, 8);
	const bristles = Math.max(3, Math.min(14, Math.round(Math.max(w0, w1) / 1.6)));
	const edges = ribbon(pts, w0, w1, 0.3, seed);
	if (mark) brush.fill(ribbonPath(edges), color, alpha * (1 - dryness) * 0.6, true);
	for (let k = 0; k < bristles; k++) {
		const f = bristles > 1 ? k / (bristles - 1) : 0.5;
		let run: Array<Vec> = [];
		const flush = (): void => {
			if (run.length > 1) brush.stroke(linePath(run), color, Math.max(0.5, (Math.max(w0, w1) / bristles) * 1.5), alpha * range(rng, 0.6, 1), false);
			run = [];
		};
		for (let i = 0; i < pts.length; i++) {
			const l = edges.left[i];
			const r = edges.right[i];
			if (!l || !r) continue;
			const u = i / pts.length;
			const dry = noise1(u * 7 + k * 3.3, seed + k) < dryness * (0.4 + u * 0.8);
			if (dry) {
				flush();
				continue;
			}
			run.push([l[0] + (r[0] - l[0]) * f, l[1] + (r[1] - l[1]) * f]);
		}
		flush();
	}
}

/** Pigment granulation: specks of the pigment settling into the ground texture, clipped to a shape. */
export function granulate(brush: Brush, clip: Path2D, x: number, y: number, w: number, h: number, count: number, dark: string, light: string): void {
	const rng = brush.rng;
	const c = brush.color;
	c.save();
	c.clip(clip);
	for (let i = 0; i < count; i++) {
		const px = x + rng() * w;
		const py = y + rng() * h;
		const s = range(rng, 0.6, 2.2);
		c.globalAlpha = range(rng, 0.12, 0.4);
		c.fillStyle = rng() < 0.6 ? dark : light;
		c.fillRect(px, py, s, s);
	}
	c.globalAlpha = 1;
	c.restore();
}

/** Ground texture laid over everything: silk weave or paper fibre, plus multiply-blended age mottling. */
export function surface(brush: Brush, w: number, h: number, kind: "silk" | "paper" | "gold", age: string, ageAlpha: number): void {
	const rng = brush.rng;
	const c = brush.color;
	if (kind === "silk") {
		const weave = new Path2D();
		for (let y = 0; y < h; y += 2.6) {
			weave.moveTo(0, y);
			weave.lineTo(w, y);
		}
		for (let x = 0; x < w; x += 2.6) {
			weave.moveTo(x, 0);
			weave.lineTo(x, h);
		}
		brush.stroke(weave, "#ffffff", 0.5, 0.05, false);
	}
	grain(brush, 0, 0, w, h, kind === "paper" ? 7000 : 3000, kind === "gold" ? "#6e5226" : "#7d705c", 0.22);
	c.globalCompositeOperation = "multiply";
	for (let i = 0; i < 40; i++) {
		brush.fill(blob(range(rng, 0, w), range(rng, 0, h), range(rng, 60, 260), range(rng, 40, 180), 0.45, i + 300), age, ageAlpha * range(rng, 0.3, 1), false);
	}
	const v = c.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.72);
	v.addColorStop(0, "rgba(255,255,255,0)");
	v.addColorStop(1, age);
	const all = new Path2D();
	all.rect(0, 0, w, h);
	brush.fill(all, v, ageAlpha * 1.4, false);
	c.globalCompositeOperation = "source-over";
}

/** Traced rings (flat [x, y, ...] lists) as one path, meant to be filled or clipped even-odd so holes stay open. */
export function ringsPath(rings: ReadonlyArray<ReadonlyArray<number>>): Path2D {
	const path = new Path2D();
	for (const ring of rings) {
		for (let i = 0; i + 1 < ring.length; i += 2) {
			const x = ring[i] ?? 0;
			const y = ring[i + 1] ?? 0;
			if (i === 0) path.moveTo(x, y);
			else path.lineTo(x, y);
		}
		path.closePath();
	}
	return path;
}

/** Bounding box of traced rings. */
export function ringsBox(rings: ReadonlyArray<ReadonlyArray<number>>): { x: number; y: number; w: number; h: number } {
	let x0 = Infinity;
	let y0 = Infinity;
	let x1 = -Infinity;
	let y1 = -Infinity;
	for (const ring of rings) {
		for (let i = 0; i + 1 < ring.length; i += 2) {
			const x = ring[i] ?? 0;
			const y = ring[i + 1] ?? 0;
			x0 = Math.min(x0, x);
			y0 = Math.min(y0, y);
			x1 = Math.max(x1, x);
			y1 = Math.max(y1, y);
		}
	}
	return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: 0, h: 0 };
}

/** Points of traced rings, for scattering texture along a silhouette. */
export function ringPoints(rings: ReadonlyArray<ReadonlyArray<number>>): Array<Vec> {
	const out: Array<Vec> = [];
	for (const ring of rings) for (let i = 0; i + 1 < ring.length; i += 2) out.push([ring[i] ?? 0, ring[i + 1] ?? 0]);
	return out;
}

/** Decode Google-polyline encoded integer rings (as written by harness/trace.py) into flat [x, y, ...] lists. */
export function decodeRings(encoded: ReadonlyArray<string>): Array<Array<number>> {
	return encoded.map((s) => {
		const out: Array<number> = [];
		const acc = [0, 0];
		let axis = 0;
		let i = 0;
		while (i < s.length) {
			let result = 0;
			let shift = 0;
			let byte = 0;
			do {
				byte = s.charCodeAt(i) - 63;
				i += 1;
				result |= (byte & 0x1f) << shift;
				shift += 5;
			} while (byte >= 0x20 && i < s.length);
			const delta = result & 1 ? ~(result >> 1) : result >> 1;
			acc[axis] = (acc[axis] ?? 0) + delta;
			out.push(acc[axis] ?? 0);
			axis ^= 1;
		}
		return out;
	});
}
