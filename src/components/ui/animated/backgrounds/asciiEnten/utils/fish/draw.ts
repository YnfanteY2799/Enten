import { sampleSpine } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/sim.ts";
import type { Fish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/types.ts";
import { clamp, lerp, smoothstep } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import {
	FLAG_FIN,
	KOI_VARIETIES,
	P_BLACK,
	P_GOLD,
	P_WHITE,
	RAINBOW_BANDS,
	SHAPES,
	bodyHalfWidth,
	isShark,
	koiLike,
	rainbowFlag,
	speciesG,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/species.ts";
import { MOTION } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/speciesMotion.ts";

export const SPINE_N = 30;
export const SPINE_MAX = 0.9;

// butterfly koi proportions, as fractions of the whole length (body + tail streamers)
export const BF_N = 48;

export const BF_MAX = 1.1; // spine sampled a little past L for the wispy streamer tips
export const BF_BODY = 0.5; // the body ends here; the rest is fins

/** Half body width of a butterfly koi (fraction of L), s = 0 snout .. BF_BODY. */
export function butterflyHalfWidth(s: number) {
	const head = Math.sqrt(clamp(s / 0.11, 0, 1));
	const taper = 1 - smoothstep(0.17, BF_BODY, s) * 0.8;
	return 0.058 * (0.3 + 0.7 * head) * taper;
}

/**
 * Butterfly koi (the Enten ring): a slender body, big translucent pectoral fans,
 * and a long veil tail that splits into two streamers and flows along the path.
 * Fins are drawn first with partial alpha (so their far ends turn into sparse edge
 * glyphs), then the opaque body on top — partial alpha never mixes two identities.
 */
export function drawButterfly(ctx: CanvasRenderingContext2D, sh: Fish) {
	const L = sh.length;
	const sp = sampleSpine(sh, BF_N, BF_MAX);
	const at = (s: number) => {
		const f = clamp(s / BF_MAX, 0, 1) * (BF_N - 1);
		const k = Math.min(BF_N - 2, Math.floor(f));
		const u = f - k;
		const o = k * 4;
		return {
			x: sp[o] + (sp[o + 4] - sp[o]) * u,
			y: sp[o + 1] + (sp[o + 5] - sp[o + 1]) * u,
			nx: sp[o + 2] + (sp[o + 6] - sp[o + 2]) * u,
			ny: sp[o + 3] + (sp[o + 7] - sp[o + 3]) * u,
		};
	};
	const code = speciesG("koi", KOI_VARIETIES.indexOf(sh.variety));
	const fill = (shade: number, flag = 0) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${code},${flag})`;
	const roll = sh.roll;
	const slim = 1 - 0.12 * Math.abs(roll);
	const hw = (s: number) => butterflyHalfWidth(s) * slim;
	const ph = sh.phase;
	/** a ribbon between two lateral offset functions (px), s0 → s1 */
	const ribbon = (s0: number, s1: number, outer: (s: number) => number, inner: (s: number) => number, steps = 10) => {
		ctx.beginPath();
		for (let i = 0; i <= steps; i++) {
			const s = s0 + ((s1 - s0) * i) / steps;
			const q = at(s);
			const o = outer(s);
			if (i === 0) ctx.moveTo(q.x + q.nx * o, q.y + q.ny * o);
			else ctx.lineTo(q.x + q.nx * o, q.y + q.ny * o);
		}
		for (let i = steps; i >= 0; i--) {
			const s = s0 + ((s1 - s0) * i) / steps;
			const q = at(s);
			const o = inner(s);
			ctx.lineTo(q.x + q.nx * o, q.y + q.ny * o);
		}
		ctx.closePath();
		ctx.fill();
	};

	// ---- tail: a wide veil from the body's end that splits into two long streamers.
	// Each lobe flutters a beat behind the body wave; alpha falls off toward the tips.
	const T0 = 0.4;
	for (const side of [-1, 1]) {
		// lateral reach of the veil edge (fraction of L)
		const reach = (s: number) => {
			const u = clamp((s - T0) / (BF_MAX - T0), 0, 1);
			const spread = Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.6 * 0.085 * (1 - 0.35 * u);
			const flutter = Math.sin(ph * 0.9 - s * 13 + side * 0.8) * 0.014 * u;
			return hw(Math.min(s, BF_BODY)) + spread + flutter;
		};
		// the fork: the inner edge parts from the midline toward the tips
		const fork = (s: number) => smoothstep(0.7, BF_MAX, s) * 0.03 + Math.sin(ph * 0.9 - s * 13 + side) * 0.006 * smoothstep(0.7, BF_MAX, s);
		const segs = 6;
		for (let k = 0; k < segs; k++) {
			const s0 = T0 + ((BF_MAX - T0) * k) / segs;
			const s1 = T0 + ((BF_MAX - T0) * (k + 1)) / segs + 0.004;
			ctx.globalAlpha = lerp(0.85, 0.24, k / (segs - 1));
			ctx.fillStyle = fill(lerp(0.74, 0.5, k / segs), FLAG_FIN);
			ribbon(
				s0,
				s1,
				(s) => side * reach(s) * L,
				(s) => side * fork(s) * L,
			);
		}
		// two thin filaments trailing past the veil: the wispiest part
		ctx.globalAlpha = 0.4;
		ctx.strokeStyle = fill(0.7, FLAG_FIN);
		ctx.lineWidth = Math.max(2, L * 0.006);
		ctx.beginPath();
		for (let i = 0; i <= 12; i++) {
			const s = 0.72 + (0.36 * i) / 12;
			const q = at(s);
			const o = side * L * (reach(s) * 0.55 + Math.sin(ph * 0.9 - s * 16 + side * 2) * 0.01);
			if (i === 0) ctx.moveTo(q.x + q.nx * o, q.y + q.ny * o);
			else ctx.lineTo(q.x + q.nx * o, q.y + q.ny * o);
		}
		ctx.stroke();
	}

	// ---- dorsal veil: shows as a ribbon along the back behind the body
	ctx.globalAlpha = 0.7;
	ctx.fillStyle = fill(0.92, FLAG_FIN);
	ribbon(
		0.3,
		0.62,
		(s) => L * (0.012 + Math.sin(ph * 0.9 - s * 11) * 0.008),
		(s) => L * (-0.012 + Math.sin(ph * 0.9 - s * 11) * 0.008),
		8,
	);

	// ---- pectoral fans: large, swept back, slowly paddling; a soft trailing edge
	const brake = sh.brake;
	for (const side of [-1, 1]) {
		const sR = 0.115;
		const q = at(sR);
		const b = at(sR + 0.04);
		const tl = Math.hypot(b.x - q.x, b.y - q.y) || 1;
		const bx = (b.x - q.x) / tl;
		const by = (b.y - q.y) / tl;
		const a = 0.85 + 0.35 * brake + Math.sin(ph * 0.5 + side * 1.3) * 0.16 - roll * side * 0.25;
		const dx = bx * Math.cos(a) + q.nx * side * Math.sin(a);
		const dy = by * Math.cos(a) + q.ny * side * Math.sin(a);
		const len = L * 0.15;
		const rx = q.x + q.nx * side * hw(sR) * L * 0.8;
		const ry = q.y + q.ny * side * hw(sR) * L * 0.8;
		const ang = Math.atan2(dy, dx);
		ctx.globalAlpha = 0.9;
		ctx.fillStyle = fill(0.82, FLAG_FIN);
		ctx.beginPath();
		ctx.ellipse(rx + dx * len * 0.42, ry + dy * len * 0.42, len * 0.46, len * 0.27, ang, 0, Math.PI * 2);
		ctx.fill();
		// the trailing fringe, bent back by the water
		ctx.globalAlpha = 0.45;
		ctx.fillStyle = fill(0.66, FLAG_FIN);
		ctx.beginPath();
		ctx.ellipse(
			rx + dx * len * 0.78 + bx * len * 0.22,
			ry + dy * len * 0.78 + by * len * 0.22,
			len * 0.32,
			len * 0.2,
			ang + side * 0.5,
			0,
			Math.PI * 2,
		);
		ctx.fill();
		// pelvic fins: smaller, further back
		const pq = at(0.27);
		const pa = 0.8 + Math.sin(ph * 0.6 + side) * 0.12;
		const pdx = bx * Math.cos(pa) + pq.nx * side * Math.sin(pa);
		const pdy = by * Math.cos(pa) + pq.ny * side * Math.sin(pa);
		const pl = L * 0.075;
		const px = pq.x + pq.nx * side * hw(0.27) * L * 0.7;
		const py = pq.y + pq.ny * side * hw(0.27) * L * 0.7;
		ctx.globalAlpha = 0.7;
		ctx.fillStyle = fill(0.74, FLAG_FIN);
		ctx.beginPath();
		ctx.ellipse(px + pdx * pl * 0.5, py + pdy * pl * 0.5, pl * 0.55, pl * 0.26, Math.atan2(pdy, pdx), 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;

	// ---- body: opaque, shaded in bands (dark flanks → lit back)
	const outline = (scale: number, s0: number, s1: number, shift = 0) => {
		ctx.beginPath();
		const steps = 22;
		for (let i = 0; i <= steps; i++) {
			const s = s0 + ((s1 - s0) * i) / steps;
			const q = at(s);
			const wv = hw(s) * L * (scale + shift);
			if (i === 0) ctx.moveTo(q.x + q.nx * wv, q.y + q.ny * wv);
			else ctx.lineTo(q.x + q.nx * wv, q.y + q.ny * wv);
		}
		for (let i = steps; i >= 0; i--) {
			const s = s0 + ((s1 - s0) * i) / steps;
			const q = at(s);
			const wv = hw(s) * L * (scale - shift);
			ctx.lineTo(q.x - q.nx * wv, q.y - q.ny * wv);
		}
		ctx.closePath();
	};
	const lit = 0.05 * Math.abs(roll);
	const bands: Array<[number, number, number, number, number]> = [
		[1, 0, BF_BODY, 0, 0.46],
		[0.7, 0.01, BF_BODY * 0.92, 0.12, 0.64 + lit],
		[0.42, 0.04, BF_BODY * 0.76, 0.22, 0.83 + lit],
		[0.2, 0.08, BF_BODY * 0.6, 0.3, 0.98],
	];
	for (const [scale, s0, s1, shift, shade] of bands) {
		ctx.fillStyle = fill(shade);
		outline(scale, s0, s1, roll * shift);
		ctx.fill();
	}
	if (sh.spots.length) {
		// pattern spots were laid out for a normal koi body (0..0.9): squeeze them onto this one
		const k = BF_BODY / 0.82;
		for (const [scale, s0, s1, shift, shade] of [bands[0], bands[2]]) {
			ctx.save();
			outline(scale, s0, s1, roll * shift);
			ctx.clip();
			for (const [s, lat, r, flag] of sh.spots) {
				const sb = s * k;
				const q = at(sb);
				const wv = hw(sb) * L * lat;
				ctx.fillStyle = fill(shade + 0.14, flag);
				ctx.beginPath();
				ctx.ellipse(q.x + q.nx * wv, q.y + q.ny * wv, r * k * L * 1.3, r * k * L * 1.05, Math.atan2(q.ny, q.nx) + Math.PI / 2, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.restore();
		}
	}
	// ---- eyes and barbels
	ctx.fillStyle = fill(0.12);
	for (const side of [-1, 1]) {
		const q = at(0.04);
		const wv = side * hw(0.04) * L * 0.62;
		ctx.beginPath();
		ctx.arc(q.x + q.nx * wv, q.y + q.ny * wv, Math.max(1.6, L * 0.008), 0, Math.PI * 2);
		ctx.fill();
	}
}

export function drawFish(ctx: CanvasRenderingContext2D, sh: Fish, useDepth: boolean) {
	if (sh.butterfly) {
		drawButterfly(ctx, sh);
		return;
	}
	const L = sh.length;
	const shape = SHAPES[sh.species];
	const motion = MOTION[sh.species];
	const koi = koiLike(sh.species);
	const shark = isShark(sh.species);
	const sp = sampleSpine(sh, SPINE_N, SPINE_MAX);
	const at = (s: number) => {
		const f = clamp(s / SPINE_MAX, 0, 1) * (SPINE_N - 1);
		const k = Math.min(SPINE_N - 2, Math.floor(f));
		const u = f - k;
		const o = k * 4;
		return {
			x: sp[o] + (sp[o + 4] - sp[o]) * u,
			y: sp[o + 1] + (sp[o + 5] - sp[o + 1]) * u,
			nx: sp[o + 2] + (sp[o + 6] - sp[o + 2]) * u,
			ny: sp[o + 3] + (sp[o + 7] - sp[o + 3]) * u,
		};
	};
	// green = species ×40 (+ koi variety ×4), red = lighting, blue = fin / pattern flag
	const code = speciesG(sh.species, sh.species === "koi" ? KOI_VARIETIES.indexOf(sh.variety) : 0);
	const dim = useDepth && !sh.ghost ? 1 - 0.4 * sh.depth : 1;
	const fill = (shade: number, flag = 0) => `rgb(${Math.round(clamp(shade * dim, 0, 1) * 255)},${code},${flag})`;

	// banking into a turn: the silhouette narrows and the lit ridge slides toward the inside
	const roll = sh.ghost ? 0 : sh.roll;
	const brake = sh.ghost ? 0 : sh.brake;
	const slim = (1 - 0.18 * Math.abs(roll)) * (useDepth && !sh.ghost ? 1 - 0.1 * sh.depth : 1);
	const hw = (s: number) => bodyHalfWidth(s, sh.species) * slim;
	const outline = (scale: number, s0: number, s1: number, shift = 0) => {
		ctx.beginPath();
		const steps = 24;
		for (let i = 0; i <= steps; i++) {
			const s = s0 + ((s1 - s0) * i) / steps;
			const q = at(s);
			const wv = hw(s) * L * (scale + shift);
			if (i === 0) ctx.moveTo(q.x + q.nx * wv, q.y + q.ny * wv);
			else ctx.lineTo(q.x + q.nx * wv, q.y + q.ny * wv);
		}
		for (let i = steps; i >= 0; i--) {
			const s = s0 + ((s1 - s0) * i) / steps;
			const q = at(s);
			const wv = hw(s) * L * (scale - shift);
			ctx.lineTo(q.x - q.nx * wv, q.y - q.ny * wv);
		}
		ctx.closePath();
	};
	/** a point at body position s, on `side`, `extra` (fraction of L) beyond the body edge */
	const lateral = (s: number, side: number, extra: number) => {
		const q = at(s);
		const wv = (hw(s) + extra) * L * side;
		return [q.x + q.nx * wv, q.y + q.ny * wv] as const;
	};
	const tangentBack = (s: number) => {
		const a = at(Math.max(0, s - 0.03));
		const b = at(Math.min(SPINE_MAX, s + 0.03));
		const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
		return [(b.x - a.x) / l, (b.y - a.y) / l] as const;
	};
	const line = (x0: number, y0: number, x1: number, y1: number) => {
		ctx.beginPath();
		ctx.moveTo(x0, y0);
		ctx.lineTo(x1, y1);
		ctx.stroke();
	};
	ctx.lineCap = "round";

	// follow-through: fins and tail lag the body wave and swing out of turns
	const tailPhase = sh.phase - SPINE_MAX * motion.waveLen * Math.PI * 2;
	const lag = Math.sin(tailPhase - 1.2) * (0.2 + 0.5 * sh.ampScale) * (koi ? 0.6 : 0.3) - sh.angVel * (koi ? 0.28 : 0.12);

	// ---- kodama: a soft glow around the spirit koi (faint coverage → sparse light edge glyphs)
	if (sh.species === "kodama" && !sh.ghost) {
		const pulse = 0.5 + 0.5 * Math.sin(sh.phase * 0.23 + L);
		ctx.globalAlpha = 0.16 + 0.1 * pulse;
		ctx.fillStyle = fill(0.9, FLAG_FIN);
		outline(2.6 + 0.4 * pulse, -0.06, SPINE_MAX + 0.05);
		ctx.fill();
		ctx.globalAlpha = 1;
	}

	// ---- pectoral + pelvic fins (drawn first; the body covers their roots)
	ctx.fillStyle = fill(sh.ghost ? 1 : koi ? 0.6 : 0.46, FLAG_FIN);
	const [p0, p1, pt, preach] = shape.pec;
	for (const side of [-1, 1]) {
		if (koi) {
			// rounded fans: flare out when braking, paddle gently, tuck on the inside of a turn
			const [bx, by] = tangentBack(0.22);
			const q = at(0.22);
			const a = 0.7 + brake * 0.7 + Math.sin(sh.phase * 0.45 + side) * (0.1 + 0.2 * brake) - roll * side * 0.3;
			const dx = bx * Math.cos(a) + q.nx * side * Math.sin(a);
			const dy = by * Math.cos(a) + q.ny * side * Math.sin(a);
			const len = L * preach * (1 + 0.25 * brake);
			const [rx, ry] = lateral(0.22, side, -0.02);
			ctx.beginPath();
			ctx.ellipse(rx + dx * len * 0.55, ry + dy * len * 0.55, len * 0.6, len * 0.32, Math.atan2(dy, dx), 0, Math.PI * 2);
			ctx.fill();
			const [vx, vy] = lateral(0.5, side, -0.02);
			ctx.beginPath();
			ctx.ellipse(
				vx + bx * len * 0.3 + q.nx * side * len * 0.2,
				vy + by * len * 0.3 + q.ny * side * len * 0.2,
				len * 0.32,
				len * 0.16,
				Math.atan2(by, bx) + side * 0.5,
				0,
				Math.PI * 2,
			);
			ctx.fill();
			continue;
		}
		// sharks / minnows: swept-back, falcate fins; outside fin spreads in a turn, both flare when braking
		const reach = preach * (1 - 0.4 * roll * side) * (1 + 0.3 * brake);
		const tipS = pt - 0.07 * brake + Math.sin(tailPhase) * 0.005;
		const [ax, ay] = lateral(p0, side, -0.01);
		const [bx, by] = lateral(p1, side, -0.01);
		const [tx, ty] = lateral(tipS, side, reach);
		ctx.beginPath();
		ctx.moveTo(ax, ay);
		ctx.quadraticCurveTo(...lateral(p0 + 0.05, side, reach * 0.8), tx, ty); // convex leading edge
		ctx.quadraticCurveTo(...lateral((p1 + tipS) / 2, side, reach * 0.28), bx, by); // concave trailing edge
		ctx.closePath();
		ctx.fill();
		if (shape.pelvic) {
			const [px, py] = lateral(0.6, side, -0.005);
			const [qx, qy] = lateral(0.66, side, -0.005);
			const [rx, ry] = lateral(0.71, side, 0.05);
			ctx.beginPath();
			ctx.moveTo(px, py);
			ctx.lineTo(rx, ry);
			ctx.lineTo(qx, qy);
			ctx.closePath();
			ctx.fill();
		}
	}

	// ---- caudal fin: rotated by the lag so it trails the body
	{
		const e = at(SPINE_MAX);
		const [tbx, tby] = tangentBack(SPINE_MAX - 0.03);
		const c = Math.cos(lag);
		const s = Math.sin(lag);
		const bx = tbx * c - tby * s;
		const by = tbx * s + tby * c;
		const nx = e.nx * c - e.ny * s;
		const ny = e.nx * s + e.ny * c;
		const [ub, ul, lb, ll] = shape.tail;
		const w0 = 0.022 * L;
		const P = (back: number, lat: number) => [e.x + bx * back * L + nx * lat * L, e.y + by * back * L + ny * lat * L] as const;
		ctx.fillStyle = fill(sh.ghost ? 1 : koi ? 0.58 : 0.48, FLAG_FIN);
		ctx.beginPath();
		ctx.moveTo(e.x + nx * w0, e.y + ny * w0);
		if (koi) {
			// long flowing fan; the trailing edge ripples a beat behind
			const ripple = Math.sin(tailPhase - 2.2) * 0.03;
			ctx.quadraticCurveTo(...P(ub * 0.45, ul * 0.75), ...P(ub, ul + ripple));
			ctx.quadraticCurveTo(...P(ub * 0.7, ul * 0.25), ...P(ub * 0.55, -ripple));
			ctx.quadraticCurveTo(...P(lb * 0.7, -ll * 0.25), ...P(lb, -ll + ripple));
			ctx.quadraticCurveTo(...P(lb * 0.45, -ll * 0.75), e.x - nx * w0, e.y - ny * w0);
		} else {
			// heterocercal crescent: long upper lobe, short lower lobe, concave trailing edge
			ctx.quadraticCurveTo(...P(ub * 0.35, ul * 0.6), ...P(ub, ul));
			ctx.quadraticCurveTo(...P(0.06, ul * 0.12), ...P(0.05, 0));
			ctx.quadraticCurveTo(...P(0.06, -ll * 0.3), ...P(lb, -ll));
			ctx.quadraticCurveTo(...P(lb * 0.35, -ll * 0.6), e.x - nx * w0, e.y - ny * w0);
		}
		ctx.closePath();
		ctx.fill();
	}

	// ---- hammerhead cephalofoil
	if (sh.species === "hammerhead") {
		const h0 = at(0.015);
		const h1 = at(0.075);
		const span = 0.16 * L;
		ctx.fillStyle = fill(sh.ghost ? 1 : 0.56);
		ctx.beginPath();
		ctx.moveTo(h0.x + h0.nx * span, h0.y + h0.ny * span);
		ctx.quadraticCurveTo(h0.x - (h1.x - h0.x) * 0.4, h0.y - (h1.y - h0.y) * 0.4, h0.x - h0.nx * span, h0.y - h0.ny * span);
		ctx.lineTo(h1.x - h1.nx * span * 0.78, h1.y - h1.ny * span * 0.78);
		ctx.lineTo(h1.x + h1.nx * span * 0.78, h1.y + h1.ny * span * 0.78);
		ctx.closePath();
		ctx.fill();
	}

	if (sh.ghost) {
		ctx.fillStyle = fill(1);
		outline(1, 0, SPINE_MAX);
		ctx.fill();
		return;
	}

	// ---- body: shaded in bands for volume (dark flanks → lit back)
	const lit = 0.05 * Math.abs(roll);
	const bands: Array<[number, number, number, number, number]> = [
		// scale, s0, s1, highlight shift, shade
		[1, 0, SPINE_MAX, 0, 0.44],
		[0.7, 0.02, 0.82, 0.12, 0.62 + lit],
		[0.42, 0.07, 0.66, 0.22, 0.81 + lit],
		[0.2, 0.15, 0.52, 0.3, 0.97],
	];
	for (const [scale, s0, s1, shift, shade] of bands) {
		if (sh.species === "rainbow") {
			// iridescent: each band is cut into stretches along the body, flagged so the renderer can run the hue along it
			for (let k = 0; k < RAINBOW_BANDS; k++) {
				const a = Math.max(s0, (k / RAINBOW_BANDS) * SPINE_MAX);
				const b = Math.min(s1, ((k + 1) / RAINBOW_BANDS) * SPINE_MAX + 0.004);
				if (b <= a) continue;
				ctx.fillStyle = fill(shade, rainbowFlag(k));
				outline(scale, a, b, roll * shift);
				ctx.fill();
			}
			continue;
		}
		// silvery flanks: the outer band takes the silver pattern colour
		ctx.fillStyle = fill(shade, shape.flank && scale === 1 ? P_WHITE : 0);
		outline(scale, s0, s1, roll * shift);
		ctx.fill();
	}

	if (sh.species === "mackerel") {
		// tiger bars: dark wavy lines across the back
		ctx.strokeStyle = fill(0.5, P_BLACK);
		ctx.lineWidth = Math.max(1.2, L * 0.014);
		for (let k = 0; k < 10; k++) {
			const s0 = 0.2 + k * 0.058;
			ctx.beginPath();
			for (let j = 0; j <= 6; j++) {
				const lat = -0.8 + (j / 6) * 1.6;
				const s = s0 + (j % 2 ? 0.018 : -0.012) + lat * 0.03;
				const q = at(s);
				const wv = hw(s) * L * lat;
				if (j === 0) ctx.moveTo(q.x + q.nx * wv, q.y + q.ny * wv);
				else ctx.lineTo(q.x + q.nx * wv, q.y + q.ny * wv);
			}
			ctx.stroke();
		}
	} else if (sh.species === "tuna") {
		// yellow finlets along both sides of the tail stock
		ctx.fillStyle = fill(0.85, P_GOLD);
		for (let s = 0.62; s < 0.86; s += 0.034)
			for (const side of [-1, 1]) {
				ctx.beginPath();
				ctx.moveTo(...lateral(s, side, -0.004));
				ctx.lineTo(...lateral(s + 0.024, side, 0.022));
				ctx.lineTo(...lateral(s + 0.026, side, -0.004));
				ctx.closePath();
				ctx.fill();
			}
	} else if (sh.species === "saury") {
		// the yellow tip of the beak
		const q = at(0.012);
		ctx.fillStyle = fill(0.95, P_GOLD);
		ctx.beginPath();
		ctx.arc(q.x, q.y, Math.max(1.6, L * 0.014), 0, Math.PI * 2);
		ctx.fill();
	} else if (sh.species === "cod") {
		// pale lateral lines
		ctx.strokeStyle = fill(0.9, P_WHITE);
		ctx.lineWidth = Math.max(1, L * 0.008);
		for (const side of [-0.62, 0.62]) {
			ctx.beginPath();
			for (let j = 0; j <= 12; j++) {
				const s = 0.14 + j * 0.06;
				const q = at(s);
				const wv = hw(s) * L * side * (1 - 0.15 * Math.sin(j * 0.8));
				if (j === 0) ctx.moveTo(q.x + q.nx * wv, q.y + q.ny * wv);
				else ctx.lineTo(q.x + q.nx * wv, q.y + q.ny * wv);
			}
			ctx.stroke();
		}
	}

	if ((koi || sh.spots.some((p) => p[3] > 0)) && sh.spots.length) {
		// pattern patches, clipped to each band and shaded like it, so they keep the volume and bend with the body
		// two clip passes (whole body, then the lit back) keep the volume at half the cost of one per band
		for (const [scale, s0, s1, shift, shade] of [bands[0], bands[2]]) {
			ctx.save();
			outline(scale, s0, s1, roll * shift);
			ctx.clip();
			for (const [s, lat, r, flag] of sh.spots) {
				const q = at(s);
				const wv = hw(s) * L * lat;
				ctx.fillStyle = fill(shade + 0.14, flag);
				ctx.beginPath();
				ctx.ellipse(q.x + q.nx * wv, q.y + q.ny * wv, r * L * 1.25, r * L * 0.9, Math.atan2(q.ny, q.nx) + Math.PI / 2, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.restore();
		}
	} else if (sh.spots.length) {
		ctx.fillStyle = fill(0.36);
		for (const [s, lat, r] of sh.spots) {
			const q = at(s);
			const wv = hw(s) * L * lat * 0.85;
			ctx.beginPath();
			ctx.ellipse(q.x + q.nx * wv, q.y + q.ny * wv, r * L, r * L * 0.7, Math.atan2(q.ny, q.nx), 0, Math.PI * 2);
			ctx.fill();
		}
	}

	if (shark) {
		// dorsal fin: a raised, bright ridge that leans a little behind the motion
		const dorsal = (s0: number, s1: number, apexS: number, width: number) => {
			const a = at(s0);
			const b = at(s1);
			const c = at(apexS);
			const off = L * (0.012 * Math.sin(tailPhase + 1.6) - 0.012 * sh.angVel);
			ctx.beginPath();
			ctx.moveTo(a.x + a.nx * hw(s0) * L * width, a.y + a.ny * hw(s0) * L * width);
			ctx.lineTo(c.x + c.nx * off, c.y + c.ny * off);
			ctx.lineTo(a.x - a.nx * hw(s0) * L * width, a.y - a.ny * hw(s0) * L * width);
			ctx.lineTo(b.x, b.y);
			ctx.closePath();
			ctx.fill();
		};
		ctx.fillStyle = fill(1, FLAG_FIN);
		dorsal(0.3, 0.46, 0.44, 0.3);
		ctx.fillStyle = fill(0.85, FLAG_FIN);
		dorsal(0.66, 0.72, 0.715, 0.2);
		// gill slits
		if (L > 160) {
			ctx.strokeStyle = fill(0.26);
			ctx.lineWidth = Math.max(1.2, L * 0.005);
			for (let k = 0; k < 5; k++) {
				const s = 0.16 + k * 0.022;
				for (const side of [-1, 1]) line(...lateral(s, side, -hw(s) * 0.5), ...lateral(s + 0.012, side, -hw(s) * 0.05));
			}
		}
	}

	if (sh.species === "tuna" || sh.species === "cod") {
		// tuna: a dark first dorsal and a yellow second one; cod: three soft dorsal fins
		const ridge = (s0: number, s1: number, apexS: number, width: number) => {
			const a = at(s0);
			const b = at(s1);
			const c = at(apexS);
			const off = L * 0.01 * Math.sin(tailPhase + 1.6);
			ctx.beginPath();
			ctx.moveTo(a.x + a.nx * hw(s0) * L * width, a.y + a.ny * hw(s0) * L * width);
			ctx.lineTo(c.x + c.nx * off, c.y + c.ny * off);
			ctx.lineTo(a.x - a.nx * hw(s0) * L * width, a.y - a.ny * hw(s0) * L * width);
			ctx.lineTo(b.x, b.y);
			ctx.closePath();
			ctx.fill();
		};
		if (sh.species === "tuna") {
			ctx.fillStyle = fill(0.5, FLAG_FIN);
			ridge(0.28, 0.42, 0.42, 0.25);
			ctx.fillStyle = fill(0.9, P_GOLD);
			ridge(0.5, 0.58, 0.6, 0.18);
		} else {
			ctx.fillStyle = fill(0.75, FLAG_FIN);
			ridge(0.26, 0.36, 0.37, 0.22);
			ridge(0.42, 0.53, 0.54, 0.2);
			ridge(0.58, 0.68, 0.69, 0.18);
		}
	}

	// ---- eyes
	ctx.fillStyle = fill(0.12);
	if (sh.species === "hammerhead") {
		const h = at(0.03);
		for (const side of [-1, 1]) {
			ctx.beginPath();
			ctx.arc(h.x + h.nx * side * 0.15 * L, h.y + h.ny * side * 0.15 * L, Math.max(1.5, L * 0.01), 0, Math.PI * 2);
			ctx.fill();
		}
	} else if (sh.species !== "minnow") {
		for (const side of [-1, 1]) {
			const [ex, ey] = lateral(0.075, side, -hw(0.075) * 0.35);
			ctx.beginPath();
			ctx.arc(ex, ey, Math.max(1.5, L * (koi ? 0.014 : 0.009)), 0, Math.PI * 2);
			ctx.fill();
		}
	}

	// ---- cod: a single chin barbel under the snout
	if (sh.species === "cod") {
		const h = at(0.0);
		const [bx, by] = tangentBack(0.02);
		ctx.strokeStyle = fill(0.75, FLAG_FIN);
		ctx.lineWidth = Math.max(1, L * 0.008);
		const sway = Math.sin(sh.phase * 0.6) * 0.012;
		line(h.x, h.y, h.x - bx * L * 0.05 + h.nx * L * sway, h.y - by * L * 0.05 + h.ny * L * sway);
	}
	// ---- koi barbels: two short whiskers at the mouth
	if (sh.species === "koi") {
		const h = at(0.01);
		const [bx, by] = tangentBack(0.02);
		ctx.strokeStyle = fill(0.7, FLAG_FIN);
		ctx.lineWidth = Math.max(1, L * 0.007);
		for (const side of [-1, 1]) {
			const sway = Math.sin(sh.phase * 0.7 + side) * 0.01;
			const x0 = h.x + h.nx * side * hw(0.01) * L * 0.6;
			const y0 = h.y + h.ny * side * hw(0.01) * L * 0.6;
			line(x0, y0, x0 - bx * L * 0.03 + h.nx * side * L * (0.035 + sway), y0 - by * L * 0.03 + h.ny * side * L * (0.035 + sway));
		}
	}
}
