/**
 * The blades egg's companions, one per blade: the pheasant (Enten) and a crow (Tobimune) perch on their hilts and are
 * drawn in the bird field; a butterfly (Magatsumi), a storm cloud with its lightning (Cloud Gouger) and a lily
 * (Koyoi) are painted straight into the effect buffer, cell by cell.
 */
import {
	B_BACK,
	B_BEAK,
	B_BODY,
	B_HEAD,
	B_PRIMARY,
	B_SHADOW,
	B_TAIL,
	B_WING,
	BIRD_SCALE,
	type Bird,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/blades/bird.ts";
import { fxPut, type FxBuf } from "@/components/ui/animated/backgrounds/asciiEnten/utils/eggs/eggs.ts";
import { clamp, smoothstep, wrapAngle } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

// ---------------------------------------------------------------- perching birds (pheasant, crow)

/** bird field green code of the crow (the pheasant is BIRD_G) */
export const CROW_G = 170;

/** the crow's colours by part: glossy black with a blue sheen on the back */
export const CROW_TINT: Record<number, RGB> = {
	[B_BODY]: [0.36, 0.38, 0.5],
	[B_BACK]: [0.44, 0.52, 0.8],
	[B_HEAD]: [0.4, 0.42, 0.58],
	[B_BEAK]: [0.66, 0.66, 0.7],
	[B_WING]: [0.32, 0.34, 0.48],
	[B_PRIMARY]: [0.22, 0.22, 0.32],
	[B_TAIL]: [0.27, 0.27, 0.38],
};

/** a perching bird: the shared Bird state plus which bird it is */
export interface Percher {
	b: Bird;
	kind: "pheasant" | "crow";
	/** the heading it settles to on the perch */
	rest: number;
}

/** A bird gliding in from (sx, sy) to perch at (ex, ey). */
export function makePercher(kind: Percher["kind"], sx: number, sy: number, ex: number, ey: number, rest: number): Percher {
	const cx = (sx + ex) / 2 + (ex > sx ? -60 : 60);
	const cy = Math.min(sy, ey) - 80;
	return {
		kind,
		rest,
		b: {
			x: sx,
			y: sy,
			heading: Math.atan2(cy - sy, cx - sx),
			phase: 0,
			flap: 1,
			alt: 1,
			state: "land",
			t: 0,
			fold: 0,
			bob: 0,
			look: 0,
			shadow: 1,
			sx,
			sy,
			cx,
			cy,
			ex,
			ey,
			vx: 0,
			vy: 0,
			prey: null,
		},
	};
}

/** send a bird off its perch (or off its approach), climbing away off-screen */
export function leavePercher(p: Percher, W: number, H: number, rand: () => number) {
	const b = p.b;
	if (b.state === "leave") return;
	b.state = "leave";
	b.t = 0;
	const a = -Math.PI / 2 + (b.x < W / 2 ? -0.7 : 0.7) + (rand() - 0.5) * 0.3;
	b.ex = b.x + Math.cos(a) * (W + H);
	b.ey = b.y + Math.sin(a) * (W + H);
}

/** Step a perching bird; returns false once it has flown off-screen. */
export function stepPercher(p: Percher, sd: number, W: number, H: number): boolean {
	const b = p.b;
	b.t += sd;
	const px = b.x;
	const py = b.y;
	if (b.state === "land") {
		// a long glide in, then a flare and down onto the hilt
		const u = Math.min(1, b.t / 3.2);
		const e = smoothstep(0, 1, u);
		const q = 1 - e;
		b.x = q * q * b.sx + 2 * q * e * b.cx + e * e * b.ex;
		b.y = q * q * b.sy + 2 * q * e * b.cy + e * e * b.ey;
		b.alt = 1 - 0.88 * smoothstep(0.3, 1, u);
		b.flap = u < 0.3 ? 1 : u < 0.78 ? 0.3 : 1;
		b.phase += sd * (u < 0.3 ? 9 : u < 0.78 ? 3 : 14);
		if (u >= 1) {
			b.state = "perch";
			b.t = 0;
		}
	} else if (b.state === "perch") {
		// wings fold, then it idles: head bobs, now and then a wing ruffle, a look around
		b.x = b.ex;
		b.y = b.ey;
		b.alt = 0.12;
		b.shadow = (b.shadow ?? 1) + (0.35 - (b.shadow ?? 1)) * Math.min(1, sd * 3);
		b.heading += wrapAngle(p.rest - b.heading) * Math.min(1, sd * 3);
		const cyc = b.t % 6.5;
		const ruffle = b.t > 3 && cyc > 5.6 ? Math.sin(((cyc - 5.6) / 0.9) * Math.PI) : 0;
		b.fold = (b.fold ?? 0) + (1 - 0.5 * ruffle - (b.fold ?? 0)) * Math.min(1, sd * (ruffle ? 10 : 3));
		b.flap = Math.max(0.18 * ruffle, (b.flap ?? 0) * Math.exp(-sd * 6));
		b.phase += sd * (ruffle ? 16 : 2);
		const pc = b.t % 9.5;
		b.look = pc > 6 && pc < 8 ? Math.sin(((pc - 6) / 2) * Math.PI * 2) * 0.9 : Math.sin(b.t * 0.37) * 0.2;
		const bc = b.t % 1.7;
		b.bob = bc < 0.35 ? Math.sin((bc / 0.35) * Math.PI) : 0;
		return true;
	} else {
		b.fold = (b.fold ?? 0) * Math.exp(-sd * 9);
		b.shadow = Math.min(1, (b.shadow ?? 1) + sd);
		b.bob = 0;
		b.look = 0;
		const want = Math.atan2(b.ey - b.y, b.ex - b.x);
		const hd = b.heading + clamp(wrapAngle(want - b.heading), -2.2 * sd, 2.2 * sd);
		const v = 40 + 420 * smoothstep(0, 1.6, b.t);
		b.x += Math.cos(hd) * v * sd;
		b.y += Math.sin(hd) * v * sd;
		b.alt = Math.min(1, 0.12 + b.t * 0.6);
		b.flap = 1;
		b.phase += sd * 14;
		const m = 420;
		if (b.x < -m || b.y < -m || b.x > W + m || b.y > H + m) return false;
	}
	const mv = Math.hypot(b.x - px, b.y - py);
	if (mv > 0.05) b.heading += wrapAngle(Math.atan2(b.y - py, b.x - px) - b.heading) * Math.min(1, sd * 8);
	return true;
}

/**
 * A crow seen from above, facing +heading: long fingered wings, a short wedge tail, a heavy beak; glossy black.
 * Same field conventions as drawBird (shade in red, CROW_G in green, the part in blue), shadow first.
 */
export function drawCrow(ctx: CanvasRenderingContext2D, b: Bird) {
	const s = BIRD_SCALE * 0.95 * (1 + 0.22 * b.alt);
	const c = Math.cos(b.heading);
	const n = Math.sin(b.heading);
	const theta = 0.95 * Math.sin(b.phase) * b.flap;
	const fold = b.fold ?? 0;
	const span = (118 * (0.45 + 0.55 * Math.cos(theta)) + 8) * (1 - 0.82 * fold);
	const hb = (b.bob ?? 0) * 4;
	const hl = (b.look ?? 0) * 4;
	const sweep = 9 * Math.sin(b.phase + 0.6) * b.flap;
	const fill = (shade: number, flag: number) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${CROW_G},${flag})`;
	const shape = (ox: number, oy: number, shadow: boolean) => {
		const P = (fx: number, ly: number) => [ox + b.x + (c * fx - n * ly) * s, oy + b.y + (n * fx + c * ly) * s] as const;
		const poly = (pts: Array<readonly [number, number]>, style: string) => {
			ctx.fillStyle = style;
			ctx.beginPath();
			pts.forEach(([fx, ly], k) => {
				const [x, y] = P(fx, ly);
				if (k) ctx.lineTo(x, y);
				else ctx.moveTo(x, y);
			});
			ctx.closePath();
			ctx.fill();
		};
		const ell = (fx: number, ly: number, rx: number, ry: number, style: string) => {
			const [x, y] = P(fx, ly);
			ctx.fillStyle = style;
			ctx.beginPath();
			ctx.ellipse(x, y, rx * s, ry * s, b.heading, 0, Math.PI * 2);
			ctx.fill();
		};
		const sh = (shade: number, flag: number) => (shadow ? fill(0.5, B_SHADOW) : fill(shade, flag));
		// the wedge tail, fanning a little
		const fan = 1 + 0.25 * Math.sin(b.t * 1.7);
		poly(
			[
				[-16, 6],
				[-50, 13 * fan],
				[-54, 0],
				[-50, -13 * fan],
				[-16, -6],
			],
			sh(0.7, B_TAIL),
		);
		// long wings with fingered tips
		for (const sd of [-1, 1]) {
			const L = span * 0.74;
			const w = (fx: number, k: number): readonly [number, number] => [fx + sweep * k - fold * 16 * k, (8 - 2 * fold + k * L) * sd];
			poly([[14, 8 * sd], w(10, 0.35), w(4, 0.7), w(-2, 0.92), w(-10, 1), w(-20, 0.94), w(-26, 0.6), w(-22, 0.25), [-14, 9 * sd]], sh(0.78, B_WING));
			if (!shadow) {
				// the primaries splay out like fingers
				for (let f = 0; f < 4; f++) {
					const k0 = 0.78 + f * 0.05;
					poly([w(2 - f * 5, k0), w(-2 - f * 5, k0 + 0.24), w(-6 - f * 5, k0)], fill(0.6, B_PRIMARY));
				}
				poly([[10, 9 * sd], w(6, 0.4), w(-6, 0.38), [-10, 10 * sd]], fill(0.9, B_BACK));
			}
		}
		ell(0, 0, 22, 11, sh(0.74, B_BODY));
		if (!shadow) ell(-2, 0, 12, 5, fill(0.88, B_BACK));
		ell(21 + hb, hl, 10, 8, sh(0.82, B_HEAD));
		if (!shadow)
			poly(
				[
					[28 + hb, 4 + hl],
					[41 + hb * 1.2, hl * 1.6],
					[28 + hb, -4 + hl],
				],
				fill(0.95, B_BEAK),
			);
	};
	const so = b.shadow ?? 1;
	shape((20 + 90 * b.alt) * so, (26 + 120 * b.alt) * so, true);
	shape(0, 0, false);
}

// ---------------------------------------------------------------- painted companions (butterfly, cloud, lily)

/** something that flies or drifts in to a spot near its blade, stays, and leaves when the egg ends */
export interface Drifter {
	x: number;
	y: number;
	/** where it comes from and where it settles */
	sx: number;
	sy: number;
	hx: number;
	hy: number;
	t: number;
	state: "in" | "stay" | "out";
	/** 0..1 how visible (fades in and out) */
	vis: number;
	phase: number;
}

export function makeDrifter(sx: number, sy: number, hx: number, hy: number, phase: number): Drifter {
	return { x: sx, y: sy, sx, sy, hx, hy, t: 0, state: "in", vis: 0, phase };
}

/**
 * Move a drifter: `inT` seconds along a gentle curve to its spot, then `wander` gives its offset while it stays;
 * leaving, it heads back off the way it came (or fades in place when `fadeOut`). Returns false once it is gone.
 */
export function stepDrifter(d: Drifter, sd: number, inT: number, wander: (t: number) => readonly [number, number], fadeOut: boolean): boolean {
	d.t += sd;
	if (d.state === "in") {
		const u = Math.min(1, d.t / inT);
		const e = smoothstep(0, 1, u);
		const [wx, wy] = wander(d.t);
		d.x = d.sx + (d.hx + wx - d.sx) * e;
		d.y = d.sy + (d.hy + wy - d.sy) * e - Math.sin(u * Math.PI) * 40;
		d.vis = Math.min(1, d.vis + sd * 1.5);
		if (u >= 1) d.state = "stay";
	} else if (d.state === "stay") {
		const [wx, wy] = wander(d.t);
		d.x += (d.hx + wx - d.x) * Math.min(1, sd * 4);
		d.y += (d.hy + wy - d.y) * Math.min(1, sd * 4);
		d.vis = Math.min(1, d.vis + sd * 1.5);
	} else {
		d.vis -= sd * (fadeOut ? 0.7 : 0.35);
		if (!fadeOut) {
			const a = Math.atan2(d.sy - d.y, d.sx - d.x);
			d.x += Math.cos(a) * 160 * sd;
			d.y += Math.sin(a) * 160 * sd - 30 * sd;
		}
		if (d.vis <= 0) return false;
	}
	return true;
}

/** visit every cell within (rx, ry) px of (cx, cy): fn gets the offset from the centre to the cell's centre */
export const cells = (cw: number, ch: number, cx: number, cy: number, rx: number, ry: number, fn: (dx: number, dy: number, c: number, r: number) => void) => {
	for (let r = Math.floor((cy - ry) / ch); r <= Math.floor((cy + ry) / ch); r++)
		for (let c = Math.floor((cx - rx) / cw); c <= Math.floor((cx + rx) / cw); c++) fn((c + 0.5) * cw - cx, (r + 0.5) * ch - cy, c, r);
};
const inE = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

/**
 * Magatsumi's butterfly, from above: four wings that open and close (narrowing across as they rise), deep violet
 * with pale edges and a crimson eye on each forewing, a dark body. k = visibility.
 */
export function paintButterfly(fx: FxBuf, d: Drifter, cw: number, ch: number, t: number, heading: number) {
	const k = d.vis;
	if (k <= 0.02) return;
	const S = 42; // half the wingspan, px
	const open = 0.18 + 0.82 * Math.abs(Math.cos(t * 7.5 + d.phase)); // fast flaps
	const ca = Math.cos(heading);
	const sa = Math.sin(heading);
	cells(cw, ch, d.x, d.y, S * 1.15, S * 1.15, (dx, dy, c, r) => {
		// into the butterfly's frame: f forward (the head), l to its side
		const f = (dx * ca + dy * sa) / S;
		const l = (-dx * sa + dy * ca) / S;
		const al = Math.abs(l);
		if (Math.abs(f) < 0.5 && al < 0.09) {
			fxPut(fx, c, r, f > 0.3 ? "o" : "|", 27, k, [36, 24, 40], true);
			return;
		}
		const lx = al / Math.max(0.12, open);
		const fore = inE(lx, f, 0.55, 0.22, 0.5, 0.42);
		const hind = inE(lx, f, 0.42, -0.36, 0.34, 0.3);
		if (!fore && !hind) return;
		const edge = fore ? !inE(lx, f, 0.55, 0.22, 0.38, 0.3) : !inE(lx, f, 0.42, -0.36, 0.22, 0.19);
		const eye = fore && inE(lx, f, 0.62, 0.26, 0.15, 0.12);
		const tile: RGB = eye ? [196, 40, 72] : edge ? [178, 128, 226] : hind ? [70, 30, 96] : [96, 40, 132];
		fxPut(fx, c, r, eye ? "@" : edge ? "%" : "&", eye ? 8 : edge ? 7 : 10, k * (edge ? 0.9 : 1), tile, true);
	});
}

/**
 * The storm cloud over Cloud Gouger: billowing puffs lit from above, a flat dark base; `charge` 0..1 flickers
 * inside before a strike, `flash` lights it up.
 */
export function paintCloud(fx: FxBuf, d: Drifter, cw: number, ch: number, t: number, charge: number, flash: number, W: number) {
	const k = d.vis;
	if (k <= 0.02) return;
	const S = clamp(W * 0.08, 76, 140);
	// [x, y, r] in units of S; the top row billows up, the bottom row is cut flat
	const puffs: ReadonlyArray<readonly [number, number, number]> = [
		[0.08, -0.38, 0.4],
		[-0.5, -0.18, 0.32],
		[0.66, -0.14, 0.3],
		[-0.18, -0.62, 0.22],
		[-0.95, 0.02, 0.22],
		[1.02, 0.04, 0.2],
		[-0.1, 0.0, 0.36],
		[0.4, 0.04, 0.3],
		[-0.62, 0.08, 0.26],
	];
	cells(cw, ch, d.x, d.y, S * 1.3, S * 0.95, (dx, dy, c, r) => {
		const x = dx / S;
		const y = dy / S;
		if (y > 0.2) return;
		let inside = 0;
		let lit = 0;
		for (const [px, py, pr] of puffs) {
			const drift = 0.04 * Math.sin(t * 0.6 + px * 3);
			const ex = x - px - drift;
			const ey = y - py;
			const q = 1 - Math.hypot(ex, ey) / pr;
			if (q > inside) {
				inside = q;
				// each puff is lit from above: brighter on its upper side
				lit = clamp(-ey / pr, -1, 1);
			}
		}
		if (inside <= 0) return;
		const under = smoothstep(-0.15, 0.2, y); // the flat dark base
		// strong relief: sunlit puff tops, a bright rim along each puff's upper edge, a dark seam where puffs meet
		const rim = inside < 0.16 && lit > 0.15 ? 0.22 : 0;
		const seam = inside < 0.1 && lit <= 0.15 && under < 0.5 ? 0.16 : 0;
		const v = clamp(0.5 + 0.5 * lit - 0.5 * under + 0.12 * inside + rim - seam, 0.1, 1.05);
		const fl = flash * (0.6 + 0.4 * Math.sin(c * 1.7 + r));
		const tile: RGB = [34 + 136 * v + 110 * fl, 37 + 140 * v + 114 * fl, 50 + 150 * v + 110 * fl];
		const sparkle = charge > 0 && under > 0.2 && Math.sin(c * 12.9898 + r * 78.233 + Math.floor(t * 14) * 3.1) > 1 - 0.5 * charge;
		if (sparkle) fxPut(fx, c, r, "*", 30, k, [tile[0] + 50, tile[1] + 60, tile[2] + 80], true);
		else if (inside < 0.06 && y < 0.12) fxPut(fx, c, r, lit > 0.2 ? "." : ":", 14, k * 0.7, null, true);
		else fxPut(fx, c, r, under > 0.6 ? "=" : rim ? "^" : lit > 0.45 ? "'" : seam ? "(" : "", 14, k * (under > 0.6 ? 0.5 : 0.4), tile, true);
	});
}

/** One lightning strike: a jagged path from the cloud to the blade, and a short fork. */
export interface Bolt {
	pts: Array<number>;
	fork: Array<number>;
	/** sim seconds when it struck */
	t0: number;
	x1: number;
	y1: number;
}

export function makeBolt(x0: number, y0: number, x1: number, y1: number, t0: number, rand: () => number): Bolt {
	let pts = [x0, y0, x1, y1];
	let amp = Math.hypot(x1 - x0, y1 - y0) * 0.22;
	for (let lv = 0; lv < 5; lv++) {
		const nx: Array<number> = [];
		for (let k = 0; k < pts.length - 2; k += 2) {
			const ax = pts[k];
			const ay = pts[k + 1];
			const bx = pts[k + 2];
			const by = pts[k + 3];
			const len = Math.hypot(bx - ax, by - ay) || 1;
			const off = (rand() - 0.5) * amp;
			nx.push(ax, ay, (ax + bx) / 2 + (-(by - ay) / len) * off, (ay + by) / 2 + ((bx - ax) / len) * off);
		}
		nx.push(pts[pts.length - 2], pts[pts.length - 1]);
		pts = nx;
		amp *= 0.55;
	}
	// a fork from a third of the way down
	const j = Math.floor(pts.length / 6) * 2;
	const fork = [pts[j], pts[j + 1]];
	let fx = pts[j];
	let fy = pts[j + 1];
	const side = rand() < 0.5 ? -1 : 1;
	for (let q = 0; q < 4; q++) {
		fx += side * (14 + rand() * 16);
		fy += 16 + rand() * 18;
		fork.push(fx, fy);
	}
	return { pts, fork, t0, x1, y1 };
}

/** how bright a bolt is `age` seconds after it struck: a flash, a flicker off, a second flash that fades */
export const boltLight = (age: number) => (age < 0 ? 0 : age < 0.09 ? 1 : age < 0.14 ? 0.15 : age < 0.5 ? 1 - (age - 0.14) / 0.36 : 0);

/** Draw the bolt's cells (white core) and light the cells around it and where it lands (glow, 0..1). */
export function paintBolt(fx: FxBuf, glow: Float32Array, touched: Array<number>, bo: Bolt, k: number, cw: number, ch: number) {
	if (k <= 0.02) return;
	const { cols, rows } = fx;
	const line = (pts: Array<number>, a: number) => {
		for (let q = 0; q < pts.length - 2; q += 2) {
			const ax = pts[q];
			const ay = pts[q + 1];
			const dx = pts[q + 2] - ax;
			const dy = pts[q + 3] - ay;
			const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (cw * 0.5)));
			const deg = ((((Math.atan2(-dy, dx) * 180) / Math.PI) % 180) + 180) % 180;
			const g = deg < 22 || deg >= 158 ? "-" : deg < 68 ? "/" : deg < 112 ? "|" : "\\";
			for (let s = 0; s <= n; s++) {
				const c = Math.floor((ax + (dx * s) / n) / cw);
				const r = Math.floor((ay + (dy * s) / n) / ch);
				fxPut(fx, c, r, g, 26, a, [205, 215, 255], true);
				// a pale halo either side of the core
				fxPut(fx, c - 1, r, "·", 30, a * 0.5, [60, 70, 120]);
				fxPut(fx, c + 1, r, "·", 30, a * 0.5, [60, 70, 120]);
			}
		}
	};
	line(bo.pts, k);
	line(bo.fork, k * 0.7);
	// the glow: around the strike point, and a little along the path
	const R = 150;
	const c1 = bo.x1 / cw;
	const r1 = bo.y1 / ch;
	for (let r = Math.max(0, Math.floor(r1 - R / ch)); r <= Math.min(rows - 1, Math.ceil(r1 + R / ch)); r++)
		for (let c = Math.max(0, Math.floor(c1 - R / cw)); c <= Math.min(cols - 1, Math.ceil(c1 + R / cw)); c++) {
			const d = Math.hypot((c + 0.5) * cw - bo.x1, (r + 0.5) * ch - bo.y1) / R;
			if (d >= 1) continue;
			const i = r * cols + c;
			const v = 0.9 * k * (1 - d) * (1 - d);
			if (v > glow[i]) {
				if (!glow[i]) touched.push(i);
				glow[i] = v;
			}
		}
}

/** Koyoi's lily, from above: six pointed white petals blushing pink at the base, yellow stamens; it opens as it arrives. */
export function paintLily(fx: FxBuf, d: Drifter, cw: number, ch: number, t: number) {
	const k = d.vis;
	if (k <= 0.02) return;
	const bloom = smoothstep(0, 1, Math.min(1, d.t / 2.2)) * (d.state === "out" ? d.vis : 1);
	const R = 40 * (0.45 + 0.55 * bloom);
	const rot = 0.25 * Math.sin(t * 0.4 + d.phase);
	cells(cw, ch, d.x, d.y, R * 1.1, R * 1.1, (dx, dy, c, r) => {
		const rr = Math.hypot(dx, dy * 1.15);
		if (rr > R) return;
		const th = Math.atan2(dy, dx) + rot;
		if (rr < R * 0.2) {
			fxPut(fx, c, r, rr < R * 0.1 ? "*" : "o", 19, k, [214, 180, 60], true);
			return;
		}
		// six petals: long pointed lobes
		const petal = R * (0.32 + 0.68 * Math.abs(Math.cos(th * 3)) ** 1.4);
		if (rr > petal) return;
		const base = rr < petal * 0.45;
		const tile: RGB = base ? [236, 170, 196] : rr > petal * 0.8 ? [214, 212, 228] : [246, 244, 250];
		const g = rr > petal * 0.8 ? ["-", "\\", "|", "/"][Math.floor(((th / Math.PI) * 4 + 4.5) % 4)] : "%";
		fxPut(fx, c, r, g, base ? 9 : 2, k, tile, true);
	});
}
