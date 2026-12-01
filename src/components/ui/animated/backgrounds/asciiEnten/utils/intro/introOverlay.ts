import { INTRO_KANJI, INTRO_KANJI_SIZE } from "@/components/ui/animated/backgrounds/asciiEnten/utils/intro/introKanji.ts";
import { clamp, hash } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

/**
 * What the opening animation paints over the finished frame: the 'lantern' light and the 'vagabond' ink-on-paper.
 * Both are drawn on the main canvas in CSS pixels (the caller sets the transform).
 */

const ease = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 2;
const easeIO = (x: number) => {
	const c = clamp(x, 0, 1);
	return c * c * (3 - 2 * c);
};

// ------------------------------------------------------------------ lantern

/** Darkness with a moonlit spot at (cx, cy) of radius R (px). `x` is how far the reveal has got, 0..1. */
export function drawLantern(ctx: CanvasRenderingContext2D, W: number, H: number, bg: RGB, cx: number, cy: number, R: number, x: number): void {
	if (x >= 1) return;
	const rgb = `${bg[0]},${bg[1]},${bg[2]}`;
	const r1 = Math.max(R, 20) * 1.1 + 24;
	ctx.save();
	// the darkness lifts completely over the end
	ctx.globalAlpha = x < 0.78 ? 1 : 1 - easeIO((x - 0.78) / 0.22);
	const g = ctx.createRadialGradient(cx, cy, r1 * 0.12, cx, cy, r1);
	g.addColorStop(0, `rgba(${rgb},0)`);
	g.addColorStop(0.5, `rgba(${rgb},0.28)`);
	g.addColorStop(0.82, `rgba(${rgb},0.84)`);
	g.addColorStop(1, `rgba(${rgb},1)`);
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, W, H);
	// a cool glow in the middle of the light (dark pages only: on paper the veil itself is the light)
	if (bg[0] + bg[1] + bg[2] < 384) {
		ctx.globalCompositeOperation = "lighter";
		const m = ctx.createRadialGradient(cx, cy, 0, cx, cy, r1 * 0.85);
		m.addColorStop(0, `rgba(150,176,255,${0.12 * (1 - x)})`);
		m.addColorStop(1, "rgba(150,176,255,0)");
		ctx.fillStyle = m;
		ctx.fillRect(0, 0, W, H);
	}
	ctx.restore();
}

// ------------------------------------------------------------------ vagabond

/**
 * 'light': bone ink (strokes, splatter, 武蔵, leaves) on dark sumi paper that matches the pond's background, so the
 * hand-off is seamless (the default). 'dark': the original, dark ink on off-white washi.
 */
export type VagabondInk = "light" | "dark";

interface Palette {
	paper: string;
	/** grain over the paper (a transparent pattern on the dark paper, which takes the pond's colour) */
	paperBase: boolean;
	ink: string;
	kanji: readonly [number, number, number];
	/** the pale washes on the paper, `rgb` + peak alpha */
	wash: readonly [string, number];
	leaf: string;
	/** the paper's edge: `rgb` + alpha at the corners */
	vig: readonly [string, number];
	bleed: string;
	bleedK: number;
	specks: readonly [string, string];
	fibre: string;
}

const BONE = "232,226,210";
const palette = (ink: VagabondInk, bg: RGB): Palette =>
	ink === "dark"
		? {
				paper: "#ebe5d3",
				paperBase: true,
				ink: "rgb(16,16,18)",
				kanji: [24, 22, 22],
				wash: ["70,62,50", 0.13],
				leaf: "rgba(24,24,26,1)",
				vig: ["120,98,60", 0.3],
				bleed: "14,14,16",
				bleedK: 1,
				specks: ["90,70,40", "255,252,240"],
				fibre: "110,90,60",
			}
		: {
				// bone ink needs dark paper: on a light page (an explicit 'light' ink) the sumi paper is its own dark
				paper: bg[0] + bg[1] + bg[2] > 384 ? "rgb(24,24,27)" : `rgb(${Math.min(255, bg[0] + 12)},${Math.min(255, bg[1] + 12)},${Math.min(255, bg[2] + 13)})`,
				paperBase: false,
				ink: `rgb(${BONE})`,
				kanji: [232, 226, 210],
				wash: [BONE, 0.05],
				leaf: `rgba(${BONE},1)`,
				vig: ["0,0,0", 0.5],
				bleed: BONE,
				bleedK: 0.8,
				specks: ["0,0,0", BONE],
				fibre: BONE,
			};

const grains: Partial<Record<VagabondInk, CanvasPattern | null>> = {};
const paperPattern = (ctx: CanvasRenderingContext2D, ink: VagabondInk, pal: Palette): CanvasPattern | null => {
	const have = grains[ink];
	if (have) return have;
	const c = document.createElement("canvas");
	c.width = c.height = 192;
	const g = c.getContext("2d");
	if (!g) return null;
	if (pal.paperBase) {
		g.fillStyle = pal.paper;
		g.fillRect(0, 0, 192, 192);
	}
	for (let i = 0; i < 2600; i++) {
		const x = hash(i * 3 + 1) * 192;
		const y = hash(i * 3 + 2) * 192;
		const dark = hash(i * 3 + 3) < 0.7;
		g.fillStyle = dark
			? `rgba(${pal.specks[0]},${(0.03 + hash(i + 77) * 0.07) * (ink === "dark" ? 1 : 2.2)})`
			: `rgba(${pal.specks[1]},${(0.05 + hash(i + 99) * 0.08) * (ink === "dark" ? 1 : 0.55)})`;
		g.fillRect(x, y, 1 + hash(i + 5) * 1.4, 1);
	}
	// a few fibres
	g.lineWidth = 0.7;
	for (let i = 0; i < 46; i++) {
		const x = hash(i * 7 + 11) * 192;
		const y = hash(i * 7 + 12) * 192;
		const a = hash(i * 7 + 13) * 6.28;
		g.strokeStyle = `rgba(${pal.fibre},${(0.05 + hash(i * 7 + 14) * 0.06) * (ink === "dark" ? 1 : 0.5)})`;
		g.beginPath();
		g.moveTo(x, y);
		g.quadraticCurveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9, x + Math.cos(a + 0.6) * 18, y + Math.sin(a + 0.6) * 14);
		g.stroke();
	}
	grains[ink] = ctx.createPattern(c, "repeat");
	return grains[ink] ?? null;
};

/** the brushed kanji, sharp and softly bled, built once */
const kanjiImgs = new Map<string, { sharp: HTMLCanvasElement; soft: HTMLCanvasElement }>();
const kanji = (ch: string, ink: VagabondInk, rgb: Palette["kanji"]) => {
	const key = ink + ch;
	let k = kanjiImgs.get(key);
	if (k) return k;
	const N = INTRO_KANJI_SIZE;
	const mk = () => {
		const c = document.createElement("canvas");
		c.width = c.height = N + 16;
		return c;
	};
	const sharp = mk();
	const soft = mk();
	const src = INTRO_KANJI[ch];
	const sg = sharp.getContext("2d");
	const fg = soft.getContext("2d");
	if (src && sg && fg) {
		const bin = atob(src);
		const img = sg.createImageData(N, N);
		for (let i = 0; i < N * N; i++) {
			if ((bin.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1) {
				img.data[i * 4] = rgb[0];
				img.data[i * 4 + 1] = rgb[1];
				img.data[i * 4 + 2] = rgb[2];
				img.data[i * 4 + 3] = 255;
			}
		}
		const tmp = document.createElement("canvas");
		tmp.width = tmp.height = N;
		tmp.getContext("2d")?.putImageData(img, 0, 0);
		sg.drawImage(tmp, 8, 8);
		fg.filter = "blur(2.6px)";
		fg.drawImage(tmp, 8, 8);
	}
	k = { sharp, soft };
	kanjiImgs.set(key, k);
	return k;
};

export interface VagabondArgs {
	el: number;
	D: number;
	/** this run's four random numbers */
	p: ReadonlyArray<number>;
	/** the brush stroke's centre line */
	yc: (x: number) => number;
	ink: VagabondInk;
	/** the pond's background colour */
	bg: RGB;
}

/** Brush stroke from x0 to x1 along `yAt`, swelling from `base` (half thickness) to a thin tip, with a dry-bristle drag. */
function brush(
	ctx: CanvasRenderingContext2D,
	x0: number,
	x1: number,
	yAt: (x: number) => number,
	base: number,
	tipK: number,
	seed: number,
	alpha: number,
	dryColor: string,
	inkColor: string,
): void {
	if (x1 - x0 < 6) return;
	const len = Math.max(1, x1 - x0);
	const half = (x: number) => base * (1 - tipK * ((x - x0) / len) ** 1.25) + 1.2;
	const top: Array<[number, number]> = [];
	const bot: Array<[number, number]> = [];
	for (let x = x0; x <= x1 + 7; x += 7) {
		const xx = Math.min(x, x1);
		const h = half(xx) * (1 + 0.09 * Math.sin(xx * 0.09 + seed) + 0.06 * Math.sin(xx * 0.27 + seed * 2));
		const y = yAt(xx);
		top.push([xx, y - h * (1 + 0.1 * Math.sin(xx * 0.05 + seed * 3))]);
		bot.push([xx, y + h * (1 + 0.1 * Math.sin(xx * 0.06 + seed * 5))]);
	}
	ctx.save();
	ctx.globalAlpha = alpha;
	ctx.fillStyle = inkColor;
	ctx.beginPath();
	ctx.moveTo(top[0][0], top[0][1]);
	for (const p of top) ctx.lineTo(p[0], p[1]);
	for (let i = bot.length - 1; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
	ctx.closePath();
	ctx.fill();
	// the brush head: a heavy round touch at the start, a flick at the end
	ctx.beginPath();
	ctx.arc(x0 + base * 0.25, yAt(x0 + base * 0.25), base * 1.12, 0, Math.PI * 2);
	ctx.fill();
	// dry brush: bristle gaps along the second half
	ctx.strokeStyle = dryColor;
	ctx.lineCap = "round";
	for (let k = 0; k < 7; k++) {
		const f = (k / 6 - 0.5) * 1.5;
		const a = x0 + len * (0.28 + 0.4 * hash(k * 5 + seed * 31));
		const b = Math.min(x1, a + len * (0.18 + 0.3 * hash(k * 5 + 2 + seed * 31)));
		ctx.lineWidth = 1 + hash(k * 5 + 3) * 1.6;
		ctx.globalAlpha = alpha * 0.55;
		ctx.beginPath();
		for (let x = a; x <= b; x += 9) {
			const y = yAt(x) + f * half(x) * 0.9;
			if (x === a) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();
	}
	ctx.restore();
}

const leaf = (ctx: CanvasRenderingContext2D, s: number) => {
	ctx.beginPath();
	ctx.moveTo(-s, 0);
	ctx.quadraticCurveTo(0, -s * 0.3, s, 0);
	ctx.quadraticCurveTo(0, s * 0.22, -s, 0);
	ctx.fill();
};

const LEAVES = 16;
function drawLeaves(ctx: CanvasRenderingContext2D, W: number, H: number, el: number, alpha: number, color: string): void {
	ctx.fillStyle = color;
	for (let i = 0; i < LEAVES; i++) {
		// they keep falling past the edge and come round again at the top
		const wrap = (v: number, n: number) => ((v % n) + n) % n;
		const x = wrap(W * hash(i * 9 + 1) - (22 + 30 * hash(i * 9 + 3)) * el + 20 * Math.sin(el * 1.2 + i), W + 100) - 50;
		const y = wrap(H * hash(i * 9 + 2) + (46 + 56 * hash(i * 9 + 4)) * el, H + 100) - 50;
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(el * (0.6 + hash(i * 9 + 5) * 1.2) + i + 0.5 * Math.sin(el * 2 + i));
		ctx.globalAlpha = alpha;
		leaf(ctx, 20 + 18 * hash(i * 9 + 6));
		ctx.restore();
	}
}

/** The 'vagabond' intro: paper (dark by default, see `VagabondInk`) with a brushed 武蔵; a bold ink stroke and a second one cut across it; the
 * paper parts along the cut and the pond comes up out of ink, grey to colour, with bamboo leaves drifting. */
export function drawVagabond(ctx: CanvasRenderingContext2D, W: number, H: number, a: VagabondArgs): void {
	const u = clamp(a.el / a.D, 0, 1);
	if (u >= 1) return;
	const pal = palette(a.ink, a.bg);
	const yc = a.yc;
	const colorK = ease((u - 0.4) / 0.42);
	const s1 = easeIO((u - 0.08) / 0.22); // the main stroke's progress
	const s2 = easeIO((u - 0.24) / 0.12); // the counter-stroke
	const aStroke = 1 - ease((u - 0.4) / 0.24);
	const opening = u - 0.32;
	let G = 0;
	for (let x = 0; x <= W; x += 40) G = Math.max(G, yc(x), H - yc(x));
	G += 60;

	// 1. the pond starts as ink: grey, and colour bleeds in
	if (colorK < 1) {
		ctx.save();
		ctx.globalCompositeOperation = "saturation";
		ctx.globalAlpha = 1 - colorK;
		ctx.fillStyle = "rgb(128,128,128)";
		ctx.fillRect(0, 0, W, H);
		ctx.restore();
	}

	// 2. the paper, parting along the cut (staggered left to right)
	const STEP = 8;
	const xs: Array<number> = [];
	for (let x = 0; x < W + STEP; x += STEP) xs.push(Math.min(x, W));
	const gaps = xs.map((x) => {
		const v = clamp((opening - 0.1 * (x / W)) / 0.3, 0, 1);
		const g = G * ease(v) * (0.9 + 0.05 * Math.sin(x * 0.011 + a.p[2] * 9) + 0.03 * Math.sin(x * 0.027 + a.p[3] * 9));
		return g + (6 * Math.sin(x * 0.045 + u * 3) + 3.5 * Math.sin(x * 0.17 - u * 5) + 1.5 * Math.sin(x * 0.41)) * clamp(g / 60, 0, 1);
	});
	const paperLeft = gaps.some((g) => g < G * 0.97);
	const up = new Path2D();
	const lo = new Path2D();
	if (paperLeft) {
		up.moveTo(-10, -10);
		up.lineTo(W + 10, -10);
		lo.moveTo(-10, H + 10);
		lo.lineTo(W + 10, H + 10);
		for (let i = xs.length - 1; i >= 0; i--) {
			up.lineTo(xs[i], yc(xs[i]) - gaps[i]);
			lo.lineTo(xs[i], yc(xs[i]) + gaps[i]);
		}
		up.closePath();
		lo.closePath();
		const paper = new Path2D();
		paper.addPath(up);
		paper.addPath(lo);
		ctx.save();
		ctx.clip(paper);
		ctx.fillStyle = pal.paper;
		ctx.fillRect(0, 0, W, H);
		const pat = paperPattern(ctx, a.ink, pal);
		if (pat) {
			ctx.fillStyle = pat;
			ctx.fillRect(0, 0, W, H);
		}
		// pale ink washes on the paper
		for (let i = 0; i < 5; i++) {
			const bx = W * (0.1 + 0.8 * hash(i * 4 + 1 + a.p[0] * 50));
			const by = H * (0.1 + 0.8 * hash(i * 4 + 2 + a.p[1] * 50));
			const br = Math.min(W, H) * (0.18 + 0.2 * hash(i * 4 + 3));
			const wg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
			wg.addColorStop(0, `rgba(${pal.wash[0]},${pal.wash[1]})`);
			wg.addColorStop(1, `rgba(${pal.wash[0]},0)`);
			ctx.fillStyle = wg;
			ctx.fillRect(bx - br, by - br, br * 2, br * 2);
		}
		// 武蔵, brushed in, then cut with the paper and gone
		const kA = ease(u / 0.1) * (1 - ease((u - 0.4) / 0.22));
		if (kA > 0.01) {
			const size = Math.min(H * 0.34, W * 0.2);
			const cxk = W / 2;
			const cyk = (yc(W / 2) + H * 0.5) / 2 - H * 0.02;
			["武", "蔵"].forEach((ch, i) => {
				const k = kanji(ch, a.ink, pal.kanji);
				const dx = cxk + (i - 0.5) * size * 1.02 - size / 2 - (size * 8) / INTRO_KANJI_SIZE;
				const dy = cyk - size / 2 - (size * 8) / INTRO_KANJI_SIZE;
				const sz = size * ((INTRO_KANJI_SIZE + 16) / INTRO_KANJI_SIZE);
				// the brush wipes it on from the top
				const wipe = ease((u - 0.02 - i * 0.025) / 0.12);
				ctx.save();
				ctx.beginPath();
				ctx.rect(dx, dy, sz, sz * wipe);
				ctx.clip();
				ctx.globalAlpha = kA * 0.5;
				ctx.drawImage(k.soft, dx - 2, dy - 2, sz + 4, sz + 4);
				ctx.globalAlpha = kA * 0.82;
				ctx.drawImage(k.sharp, dx, dy, sz, sz);
				ctx.restore();
			});
		}
		// bamboo leaves on the paper
		drawLeaves(ctx, W, H, a.el, 0.78 * (1 - ease((u - 0.9) / 0.1)), pal.leaf);
		// the edges of old paper
		const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
		vg.addColorStop(0, `rgba(${pal.vig[0]},0)`);
		vg.addColorStop(1, `rgba(${pal.vig[0]},${pal.vig[1]})`);
		ctx.fillStyle = vg;
		ctx.fillRect(0, 0, W, H);
		ctx.restore();

		// ink bleeding along the torn edges, onto the pond
		const aBleed = opening > 0 ? 0.8 * (1 - ease((u - 0.45) / 0.4)) : 0;
		if (aBleed > 0.01) {
			ctx.save();
			ctx.lineJoin = "round";
			for (const [lw, al] of [
				[46, 0.05],
				[28, 0.09],
				[15, 0.18],
				[6, 0.5],
			] as const) {
				ctx.lineWidth = lw;
				ctx.strokeStyle = `rgba(${pal.bleed},${al * aBleed * pal.bleedK})`;
				for (const sgn of [-1, 1]) {
					ctx.beginPath();
					for (const [i, x] of xs.entries()) {
						if (i) ctx.lineTo(x, yc(x) + sgn * gaps[i]);
						else ctx.moveTo(x, yc(x) + sgn * gaps[i]);
					}
					ctx.stroke();
				}
			}
			ctx.restore();
		}

		// pass 2 of the leaves: over the pond they are pale
		const out = new Path2D();
		out.rect(-10, -10, W + 20, H + 20);
		out.addPath(paper);
		ctx.save();
		ctx.clip(out, "evenodd");
		drawLeaves(ctx, W, H, a.el, 0.5 * ease((u - 0.34) / 0.2) * (1 - ease((u - 0.9) / 0.1)), "rgba(178,206,196,1)");
		ctx.restore();
	} else {
		// the paper is gone: only leaves over the pond
		ctx.save();
		drawLeaves(ctx, W, H, a.el, 0.5 * (1 - ease((u - 0.9) / 0.1)), "rgba(178,206,196,1)");
		ctx.restore();
	}

	// 3. the strokes
	if (aStroke > 0.01) {
		const xh = -0.02 * W + s1 * 1.08 * W;
		brush(ctx, -0.02 * W, xh, yc, H * 0.036, 0.86, a.p[0] * 10, aStroke, pal.paper, pal.ink);
		if (s2 > 0) {
			// the second blade: shorter, thinner, from the other side, crossing the first
			const xa = W * 0.9;
			const xb = W * 0.9 - s2 * W * 0.78;
			const y2 = (x: number) => yc(W / 2) - H * 0.13 + ((xa - x) / (W * 0.8)) * H * 0.24 - (x - W / 2) * 0.02;
			ctx.save();
			ctx.translate(W, 0);
			ctx.scale(-1, 1);
			brush(ctx, W - xa, W - xb, (x) => y2(W - x), H * 0.017, 0.9, a.p[1] * 10 + 3, aStroke * 0.95, pal.paper, pal.ink);
			ctx.restore();
		}
	}

	// 4. the cut: a bright flash runs along the stroke
	const fl = (u - 0.3) / 0.1;
	if (fl > 0 && fl < 1.5) {
		const head = easeIO(fl) * W * 1.1;
		const tail = Math.max(-20, head - W * 0.5);
		const g = ctx.createLinearGradient(tail, 0, head, 0);
		g.addColorStop(0, "rgba(245,240,228,0)");
		g.addColorStop(1, "rgba(250,246,236,0.95)");
		ctx.save();
		ctx.globalAlpha = 1 - clamp((fl - 1) / 0.5, 0, 1);
		ctx.strokeStyle = g;
		ctx.lineCap = "round";
		for (const [lw, al] of [
			[11, 0.22],
			[3, 1],
		] as const) {
			ctx.lineWidth = lw;
			ctx.globalAlpha *= al;
			ctx.beginPath();
			for (let x = tail; x <= head; x += 12) {
				if (x === tail) ctx.moveTo(x, yc(x));
				else ctx.lineTo(x, yc(x));
			}
			ctx.stroke();
			ctx.globalAlpha = 1 - clamp((fl - 1) / 0.5, 0, 1);
		}
		ctx.restore();
	}

	// 5. splatter flung off the end of the stroke, drying away
	const sA = 0.9 * (1 - ease((u - 0.42) / 0.3));
	if (sA > 0.01 && s1 > 0.4) {
		ctx.save();
		ctx.fillStyle = pal.ink;
		for (let i = 0; i < 54; i++) {
			const fx = 0.5 + 0.55 * hash(i * 6 + 1 + a.p[3] * 40);
			if (fx > -0.02 + s1 * 1.08) continue;
			const x = fx * W + (hash(i * 6 + 2) - 0.5) * 90;
			const y = yc(Math.min(W, fx * W)) + (hash(i * 6 + 3) + hash(i * 6 + 4) - 1) * H * 0.14;
			const r = 1 + 7 * hash(i * 6 + 5) ** 2.4;
			ctx.globalAlpha = sA * (0.55 + 0.45 * hash(i * 6 + 6));
			ctx.beginPath();
			ctx.ellipse(x, y, r * 1.25, r, (hash(i + 3) - 0.5) * 1.2, 0, Math.PI * 2);
			ctx.fill();
		}
		ctx.restore();
	}
}
