import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import {
	FLAG_FIN,
	P_BLACK,
	P_GOLD,
	P_RED,
	P_WHITE,
	SHAPES,
	SPECIES_CODE,
	SPECIES_STEP,
} from "@/components/ui/animated/backgrounds/asciiEnten/utils/species.ts";
import type { Shape } from "@/components/ui/animated/backgrounds/asciiEnten/utils/species.ts";

/** turtles go into the fish field just above the last species code (and below the frogs) */
export const TURTLE_G = SPECIES_CODE.length * SPECIES_STEP + 8;

/** a green sea turtle: olive-brown shell with dark seams and amber scutes, grey-green spotted skin */
export const TURTLE_SHAPE: Shape = {
	...SHAPES.cod,
	tint: [0.66, 0.56, 0.32],
	finTint: [0.56, 0.68, 0.5],
	pattern: { [P_BLACK]: [0.15, 0.12, 0.06], [P_GOLD]: [0.92, 0.7, 0.32], [P_WHITE]: [0.88, 0.9, 0.76], [P_RED]: [0.78, 0.66, 0.4] },
};

export interface Turtle {
	x: number;
	y: number;
	heading: number;
	/** nose to tail, px */
	len: number;
	/** flipper stroke phase */
	phase: number;
	/** 0..1: rising from below / diving */
	vis: number;
	v: number;
	state: "swim" | "dive" | "off";
	t: number;
	turn: number;
	/** leaving: the way to the nearest edge */
	exitA: number;
}

/** a sea turtle seen from above: long front flippers rowing in a slow power stroke, small rear flippers steering */
export function drawTurtle(ctx: CanvasRenderingContext2D, tu: Turtle) {
	const L = tu.len;
	const c = Math.cos(tu.heading);
	const n = Math.sin(tu.heading);
	const fill = (shade: number, flag = 0) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${TURTLE_G},${flag})`;
	const ell = (fx: number, ly: number, rx: number, ry: number, rot: number, style: string) => {
		ctx.fillStyle = style;
		ctx.beginPath();
		ctx.ellipse(tu.x + (c * fx - n * ly) * L, tu.y + (n * fx + c * ly) * L, rx * L, ry * L, tu.heading + rot, 0, Math.PI * 2);
		ctx.fill();
	};
	ctx.globalAlpha = clamp(tu.vis, 0, 1);
	const s = Math.sin(tu.phase);
	const look = Math.sin(tu.phase * 0.5) * 0.02;
	for (const sd of [-1, 1]) {
		// front flipper: swept forward, then rowed back
		const a = sd * (Math.PI / 2 + 0.25 + 0.6 * s);
		const bx = 0.14;
		const by = sd * 0.2;
		ell(bx + Math.cos(a) * 0.2, by + Math.sin(a) * 0.2, 0.23, 0.062, a, fill(0.8, FLAG_FIN));
		ell(bx + Math.cos(a) * 0.26, by + Math.sin(a) * 0.26, 0.05, 0.03, a, fill(0.85, P_WHITE));
		// rear flipper
		const ar = sd * (Math.PI * 0.8 + 0.15 * Math.sin(tu.phase + 1));
		ell(-0.24 + Math.cos(ar) * 0.08, sd * 0.15 + Math.sin(ar) * 0.08, 0.1, 0.05, ar, fill(0.75, FLAG_FIN));
	}
	ell(-0.37, 0, 0.05, 0.03, 0, fill(0.7, FLAG_FIN));
	ell(0.34, look, 0.08, 0.07, 0, fill(0.75, FLAG_FIN));
	ell(0.45, look * 1.4, 0.11, 0.085, 0, fill(0.9, FLAG_FIN));
	ell(0.47, look * 1.4, 0.05, 0.04, 0, fill(0.85, P_WHITE));
	// shell: a pale rim, dark seams, amber vertebral scutes down the middle, olive costal scutes either side
	ell(0, 0, 0.34, 0.27, 0, fill(0.72, P_RED));
	ell(0, 0, 0.305, 0.235, 0, fill(0.5, P_BLACK));
	for (const x of [0.15, 0, -0.15]) ell(x, 0, 0.07, 0.06, 0, fill(0.92, P_GOLD));
	for (const sd of [-1, 1]) for (const x of [0.12, -0.01, -0.14]) ell(x, sd * 0.14, 0.066, 0.055, 0, fill(0.82));
	ctx.globalAlpha = 1;
}
