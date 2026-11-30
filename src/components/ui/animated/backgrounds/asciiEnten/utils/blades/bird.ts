import type { Fish } from "@/components/ui/animated/backgrounds/asciiEnten/utils/fish/types.ts";
import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

/** bird field codes: green channel marks the bird, blue holds the part */
export const BIRD_G = 200;

/** the pheasant is drawn big: the Enten koi are long */
export const BIRD_SCALE = 1.65;

export const B_SHADOW = 10;
export const B_BODY = 40;
export const B_BACK = 60;
export const B_HEAD = 90;
export const B_FACE = 120;
export const B_BEAK = 150;
export const B_WING = 175;
export const B_TAIL = 235;
export const B_WINGBAR = 200;
export const B_PRIMARY = 220;
export const B_TAILBAR = 250;

export const BIRD_TINT: Record<number, RGB> = {
	[B_BODY]: [0.2, 0.5, 0.33],
	[B_BACK]: [0.3, 0.64, 0.42],
	[B_HEAD]: [0.18, 0.62, 0.58],
	[B_FACE]: [0.98, 0.16, 0.14],
	[B_BEAK]: [0.98, 0.9, 0.62],
	[B_WING]: [0.5, 0.38, 0.24],
	[B_WINGBAR]: [0.86, 0.76, 0.5],
	[B_PRIMARY]: [0.4, 0.31, 0.2],
	[B_TAIL]: [0.84, 0.72, 0.46],
	[B_TAILBAR]: [0.27, 0.21, 0.14],
};

export const BIRD_PARTS = [B_SHADOW, B_BODY, B_BACK, B_HEAD, B_FACE, B_BEAK, B_WING, B_WINGBAR, B_PRIMARY, B_TAIL, B_TAILBAR];

/** nearest part code for a sampled blue value */
export const birdPart = (b: number) => {
	let best = B_BODY;
	let bd = 1e9;
	for (const p of BIRD_PARTS) {
		const d = Math.abs(p - b);
		if (d < bd) {
			bd = d;
			best = p;
		}
	}
	return best;
};

export interface Bird {
	x: number;
	y: number;
	heading: number;
	/** wing-beat phase and how hard it flaps (0 glide .. 1) */
	phase: number;
	flap: number;
	/** 0 = at the water .. 1 = high up (bigger, shadow further away) */
	alt: number;
	/** in / grab / out: taking a koi. land / perch / leave: the finale, sitting on Enten's handle */
	state: "in" | "grab" | "out" | "land" | "perch" | "leave";
	t: number;
	/** 0 = wings spread .. 1 = folded along the body (perched) */
	fold?: number;
	/** head bob forward (0..1) and a sideways turn of the head (−1..1, preening / looking around) */
	bob?: number;
	look?: number;
	/** shadow offset scale (perched it sits close above the sword, so its shadow falls close) */
	shadow?: number;
	sx: number;
	sy: number;
	cx: number;
	cy: number;
	ex: number;
	ey: number;
	vx: number;
	vy: number;
	prey: Fish | null;
}

/**
 * A green pheasant seen from above, facing +heading: long barred tail, brown wings with a pale bar and
 * dark primaries, a dark-green body, an iridescent green head with red face wattles and a pale beak.
 * Its shadow is drawn first, offset by altitude, so the bird always sits on top of it.
 */
export function drawBird(ctx: CanvasRenderingContext2D, b: Bird) {
	const s = BIRD_SCALE * (1 + 0.22 * b.alt);
	const c = Math.cos(b.heading);
	const n = Math.sin(b.heading);
	const theta = 0.95 * Math.sin(b.phase) * b.flap;
	const fold = b.fold ?? 0;
	const span = (100 * (0.45 + 0.55 * Math.cos(theta)) + 8) * (1 - 0.8 * fold);
	const hb = (b.bob ?? 0) * 5;
	const hl = (b.look ?? 0) * 5;
	const sweep = 10 * Math.sin(b.phase + 0.6) * b.flap;
	const fill = (shade: number, flag: number) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${BIRD_G},${flag})`;
	const shape = (ox: number, oy: number, shadow: boolean) => {
		const P = (fx: number, ly: number) => [ox + b.x + (c * fx - n * ly) * s, oy + b.y + (n * fx + c * ly) * s] as const;
		const poly = (pts: Array<[number, number]>, style: string) => {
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
		// the long tail, swaying a little, with dark bars
		const tailPt = (u: number, side: number) => {
			const fx = -16 - u * 140;
			const w = (9 * (1 - u) + 3.5) * side;
			return [fx, w + Math.sin(b.t * 2.1 + u * 2.4) * 7 * u] as [number, number];
		};
		const tp: Array<[number, number]> = [];
		for (let k = 0; k <= 10; k++) tp.push(tailPt(k / 10, 1));
		for (let k = 10; k >= 0; k--) tp.push(tailPt(k / 10, -1));
		poly(tp, sh(0.82, B_TAIL));
		if (!shadow)
			for (let u = 0.12; u < 0.98; u += 0.12) {
				const a0 = tailPt(u, 1);
				const a1 = tailPt(u + 0.035, 1);
				const b1 = tailPt(u + 0.035, -1);
				const b0 = tailPt(u, -1);
				poly([a0, a1, b1, b0], fill(0.7, B_TAILBAR));
			}
		// short, broad, rounded wings (pheasants are built for a burst of flight), dark fingered primaries at the tip
		for (const sd of [-1, 1]) {
			const L = span * 0.72;
			// folded: the wing lies back along the body
			const w = (fx: number, k: number): [number, number] => [fx + sweep * k - fold * 14 * k, (10 - 2 * fold + k * L) * sd];
			const wing: Array<[number, number]> = [
				[15, 9 * sd],
				w(12, 0.35),
				w(6, 0.7),
				w(-4, 0.95),
				w(-16, 1),
				w(-27, 0.88),
				w(-31, 0.55),
				w(-26, 0.22),
				[-15, 11 * sd],
			];
			poly(wing, sh(0.8, B_WING));
			if (!shadow) {
				// pale coverts along the front of the wing, dark primaries at the tip
				poly([[13, 10 * sd], w(10, 0.4), w(4, 0.55), w(-6, 0.45), w(-8, 0.15)], fill(0.92, B_WINGBAR));
				poly([w(5, 0.72), w(-4, 0.95), w(-16, 1), w(-27, 0.88), w(-24, 0.7)], fill(0.72, B_PRIMARY));
			}
		}
		// body, back, head
		ell(0, 0, 27, 14, sh(0.78, B_BODY));
		if (!shadow) ell(-4, 0, 15, 6.5, fill(0.9, B_BACK));
		ell(27 + hb, hl, 12, 8.5, sh(0.92, B_HEAD));
		if (!shadow) {
			for (const sd of [-1, 1]) ell(30 + hb, 5.5 * sd + hl * 1.2, 4.6, 3.8, fill(0.95, B_FACE));
			ell(40 + hb * 1.2, hl * 1.8, 4.5, 2.8, fill(0.95, B_BEAK));
		}
	};
	// shadow on the water: further away (down-right) the higher it flies
	const so = b.shadow ?? 1;
	shape((20 + 90 * b.alt) * so, (26 + 120 * b.alt) * so, true);
	shape(0, 0, false);
}
