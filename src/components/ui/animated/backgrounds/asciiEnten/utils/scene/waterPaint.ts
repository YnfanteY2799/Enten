import { SUB, smoothstep } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { WAVE_TRAINS } from "@/components/ui/animated/backgrounds/asciiEnten/utils/decorConsts.ts";
import type { SafeArea } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";
import type { WaterSurface } from "./waterSurface.ts";

/** A thin, continuous elliptical ring of ripples (the Enten finale's ring along the koi's path). */
export interface RippleRing {
	cx: number;
	cy: number;
	rx: number;
	ry: number;
	/** strength 0..1 */
	a: number;
	/** phase: the ring's soft breaks drift around with it */
	t: number;
}

/** The water's per-frame prep: swell tables for the shimmer, ripple rings rasterised along their circumference, moonlit crest lines and the simulated height field. Call `paint` once a frame; the buffers it fills are then read from the returned object. */
export function createWaterPaint(env: { safe: SafeArea; reduceMotion: MediaQueryList; water: WaterSurface }) {
	const { safe, reduceMotion, water } = env;
	const { waves, waveSim, waterLevelN, waterConfig } = water;
	let wA = new Float32Array(0);
	let wB = new Float32Array(0);
	let wC = new Float32Array(0);
	let wD = new Float32Array(0);
	let ringA = new Float32Array(0);
	let ringG = new Uint8Array(0);
	let ringTouched: Array<number> = [];
	let wvX = new Float32Array(0);
	let wvY = new Float32Array(0);
	let caT = new Float32Array(0);
	let feather = new Float32Array(0);
	let moonC = new Float32Array(0);
	let featherKey = "";

	const paint = (p: { cols: number; rows: number; t: number; W: number; H: number; cw: number; ch: number; rings?: Array<RippleRing> }) => {
		const { cols, rows, t, W, H, cw, ch } = p;
		// --- water: swell tables for the shimmer, and ripple rings rasterised along their circumference
		const wc = reduceMotion.matches ? null : waterConfig();
		const shimmer = !!wc && wc.shimmer;
		const shimmerThr = wc?.lively ? 1.75 : 2.15;
		const shimmerA = wc?.lively ? 0.34 : 0.24;
		if (shimmer) {
			const m = wc!.lively ? 1.6 : 1;
			if (wA.length !== cols) {
				wA = new Float32Array(cols);
				wB = new Float32Array(rows);
				wC = new Float32Array(cols + 2 * rows);
				wD = new Float32Array(cols + rows + 1);
			}
			for (let k = 0; k < cols; k++) wA[k] = Math.sin(k * 0.23 + t * 0.55 * m);
			for (let k = 0; k < rows; k++) wB[k] = Math.sin(k * 0.37 - t * 0.42 * m);
			for (let k = 0; k < wC.length; k++) wC[k] = Math.sin(k * 0.11 + t * 0.7 * m);
			for (let k = 0; k < wD.length; k++) wD[k] = Math.sin(k * 0.16 - t * 0.35 * m + 1.3);
		}
		if (ringA.length !== cols * rows) {
			ringA = new Float32Array(cols * rows);
			ringG = new Uint8Array(cols * rows);
			ringTouched = [];
		}
		for (const k of ringTouched) ringA[k] = 0;
		ringTouched = [];
		// medium / high: moonlit water — thin crest lines from three warped wave trains, plus the (gentle) simulated ripples
		const lvR = wc ? waterLevelN() : 0;
		if (lvR) waveSim.ensure(cols, rows);
		const hCur = waveSim.height;
		const dispK = lvR === 2 ? 55 : 40; // half-cells of shift per unit of ripple slope: only fresh rings shift things, by one
		const fH = rows * SUB;
		if (lvR) {
			// per-frame 1-D tables: phase_j(c, r) = X_j(c) + Y_j(r), so sin = sX·cY + cX·sY (a few multiplies per cell)
			if (wvX.length !== 6 * cols || wvY.length !== 6 * rows) {
				wvX = new Float32Array(6 * cols);
				wvY = new Float32Array(6 * rows);
			}
			const sp = wc?.lively ? 1.45 : 1;
			for (let j = 0; j < 3; j++) {
				const T = WAVE_TRAINS[j];
				const k = (Math.PI * 2) / T.lam;
				const kx = Math.cos(T.dir) * k;
				const ky = Math.sin(T.dir) * k;
				const om = k * T.v * sp;
				for (let q = 0; q < cols; q++) {
					const px = q * cw + cw / 2;
					const ph = px * kx + T.wa * Math.sin(px * T.wkx + t * 0.19 * (j + 1) * sp) - om * t;
					wvX[6 * q + 2 * j] = Math.sin(ph);
					wvX[6 * q + 2 * j + 1] = Math.cos(ph);
				}
				for (let q = 0; q < rows; q++) {
					const py = q * ch + ch / 2;
					const ph = py * ky + T.wa * 0.8 * Math.sin(py * T.wky - t * 0.15 * (j + 1) * sp + j * 1.7);
					wvY[6 * q + 2 * j] = Math.sin(ph);
					wvY[6 * q + 2 * j + 1] = Math.cos(ph);
				}
			}
			if (lvR === 2) {
				if (caT.length !== cols + rows + 16) caT = new Float32Array(cols + rows + 16);
				for (let k = 0; k < cols + 8; k++) caT[k] = Math.sin((k - 4) * cw * 0.043 + t * 0.9);
				for (let k = 0; k < rows + 8; k++) caT[cols + 8 + k] = Math.sin((k - 4) * ch * 0.061 - t * 0.7);
			}
		}
		if (lvR === 2) {
			if (moonC.length !== cols) moonC = new Float32Array(cols);
			const mx = W * (0.7 + 0.03 * Math.sin(t * 0.05));
			const mw = W * 0.1;
			for (let q = 0; q < cols; q++) moonC[q] = Math.exp(-(((q * cw + cw / 2 - mx) / mw) ** 2));
		}
		// a wide, soft elliptical feather under the overlay (no edges): water continues under the heading, a little dimmer
		const fKey = `${cols}|${rows}|${W}|${H}|${safe.x}|${safe.y}|${safe.w}|${safe.h}`;
		if (featherKey !== fKey) {
			featherKey = fKey;
			feather = new Float32Array(cols * rows);
			const fcx = (safe.x + safe.w / 2) * W;
			const fcy = (safe.y + safe.h / 2) * H;
			const frx = Math.max(1, (safe.w * W) / 2);
			const fry = Math.max(1, (safe.h * H) / 2);
			for (let r = 0; r < rows; r++)
				for (let c = 0; c < cols; c++) {
					const d = Math.hypot((c * cw + cw / 2 - fcx) / frx, (r * ch + ch / 2 - fcy) / fry);
					feather[r * cols + c] = 0.5 + 0.5 * smoothstep(0.35, 1.45, d);
				}
		}
		for (const wv of waves) {
			const k = wv.age / wv.life;
			const al = wv.amp * Math.pow(1 - k, 1.4) * Math.min(1, wv.age * 6);
			if (al < 0.05) continue;
			// low: one ring (two when lively); medium / high: three thin rings spaced apart, inner ones fainter
			const rings = lvR ? 3 : wc?.lively ? 2 : 1;
			for (let q = 0; q < rings; q++) {
				const R = lvR ? 4 + wv.ringSpeed * wv.age - q * 22 : (4 + wv.ringSpeed * wv.age) * (q ? 0.62 : 1);
				if (R < 3) break;
				const aq = lvR ? al * (1 - q * 0.3) : q ? al * 0.55 : al;
				const n = Math.max(8, Math.ceil((Math.PI * 2 * R) / (cw * 0.75)));
				for (let s2 = 0; s2 < n; s2++) {
					const ang = (s2 / n) * Math.PI * 2;
					const px = wv.x + Math.cos(ang) * R;
					const py = wv.y + Math.sin(ang) * R * 0.82;
					const cc = Math.floor(px / cw);
					const rr = Math.floor(py / ch);
					if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
					const id = rr * cols + cc;
					if (aq <= ringA[id]) continue;
					if (!ringA[id]) ringTouched.push(id);
					ringA[id] = aq;
					// tangent direction → | / \ -
					const deg = ((Math.atan2(Math.cos(ang) * 0.82, -Math.sin(ang)) * 180) / Math.PI + 360) % 180;
					ringG[id] = deg < 25 || deg >= 155 ? 3 : deg < 70 ? 2 : deg < 110 ? 0 : 1;
				}
			}
		}
		for (const rg of p.rings ?? []) {
			if (rg.a < 0.02) continue;
			const n = Math.max(16, Math.ceil((Math.PI * (rg.rx + rg.ry)) / (cw * 0.6)));
			for (let s2 = 0; s2 < n; s2++) {
				const ang = (s2 / n) * Math.PI * 2;
				// soft, slowly drifting breaks so it reads as rippling water, not a drawn line
				const aq = rg.a * (0.55 + 0.45 * Math.sin(ang * 9 + rg.t * 1.1) * Math.sin(ang * 4 - rg.t * 0.6));
				if (aq < 0.12) continue;
				const cc = Math.floor((rg.cx + Math.cos(ang) * rg.rx) / cw);
				const rr = Math.floor((rg.cy + Math.sin(ang) * rg.ry) / ch);
				if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
				const id = rr * cols + cc;
				if (aq <= ringA[id]) continue;
				if (!ringA[id]) ringTouched.push(id);
				ringA[id] = aq;
				const deg = ((Math.atan2(Math.cos(ang) * rg.ry, -Math.sin(ang) * rg.rx) * 180) / Math.PI + 360) % 180;
				ringG[id] = deg < 25 || deg >= 155 ? 3 : deg < 70 ? 2 : deg < 110 ? 0 : 1;
			}
		}
		return { shimmer, shimmerThr, shimmerA, lvR, hCur, dispK, fH };
	};

	return {
		paint,
		get wA() {
			return wA;
		},
		get wB() {
			return wB;
		},
		get wC() {
			return wC;
		},
		get wD() {
			return wD;
		},
		get ringA() {
			return ringA;
		},
		get ringG() {
			return ringG;
		},
		get wvX() {
			return wvX;
		},
		get wvY() {
			return wvY;
		},
		get caT() {
			return caT;
		},
		get feather() {
			return feather;
		},
		get moonC() {
			return moonC;
		},
	};
}
