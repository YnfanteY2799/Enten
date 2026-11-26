import { clamp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

/** frogs are drawn into the fish field with green id FROG_G + kind × 5 (above every fish code) */
export const FROG_G = 232;

export const FROG_TONGUE = 245;
export type FrogKind = "green" | "tree" | "toad" | "bull";
export const FROG_KINDS: Array<FrogKind> = ["green", "tree", "toad", "bull"];

export interface FrogLook {
	tint: RGB;
	eye: RGB;
	glyphs: string;
	size: [number, number];
	/** body width multiplier (toads are squat) */
	wide: number;
	/** seconds between hops / croaks */
	hop: [number, number];
	croak: [number, number];
	puff: number;
}

export const FROG_LOOK: Record<FrogKind, FrogLook> = {
	// common green frog
	green: { tint: [0.66, 1.0, 0.3], eye: [1.0, 0.86, 0.36], glyphs: "&%8&", size: [1, 1.2], wide: 1, hop: [7, 16], croak: [5, 13], puff: 1 },
	// tiny bright tree frog with red eyes, restless
	tree: { tint: [0.4, 1.0, 0.52], eye: [1.0, 0.42, 0.3], glyphs: "%:&", size: [0.68, 0.78], wide: 0.92, hop: [4, 9], croak: [7, 14], puff: 0.7 },
	// warty brown-olive toad on the rocks: squat, slow, short hops
	toad: {
		tint: [0.82, 0.66, 0.4],
		eye: [1.0, 0.78, 0.36],
		glyphs: "o%8:",
		size: [1, 1.1],
		wide: 1.18,
		hop: [13, 24],
		croak: [9, 18],
		puff: 0.8,
	},
	// big dark-olive bullfrog on the larger pads: rarely moves, deep croak with a ring
	bull: {
		tint: [0.5, 0.76, 0.3],
		eye: [1.0, 0.86, 0.36],
		glyphs: "&8@8",
		size: [1.36, 1.5],
		wide: 1.05,
		hop: [16, 28],
		croak: [6, 12],
		puff: 1.3,
	},
};

export const FROG_TONGUE_TINT: RGB = [1.0, 0.45, 0.55];

export const FROG_GLYPHS = Object.values(FROG_LOOK)
	.map((l) => l.glyphs)
	.join("");

export interface Frog {
	kind: FrogKind;
	site: number;
	x: number;
	y: number;
	heading: number;
	/** heading it turns toward while sitting (e.g. a fly) */
	face: number;
	state: "in" | "sit" | "hop" | "out";
	/** hop: from → to over dur seconds; u = 0..1 progress */
	fromX: number;
	fromY: number;
	toX: number;
	toY: number;
	u: number;
	dur: number;
	/** seconds before a queued leave starts */
	wait: number;
	alpha: number;
	blink: number;
	blinkLeft: number;
	croak: number;
	croakT: number;
	hopIn: number;
	size: number;
	/** tongue flick toward (tx, ty), u = 0..1; done = the catch was already checked */
	tongue: null | { tx: number; ty: number; u: number; done: boolean };
	/** seconds before it may flick again */
	tongueCd: number;
	id: number;
	/** 1 when it has just arrived (a soft glow around it), fading to 0 */
	glow: number;
}

/**
 * The frog's tongue, drawn into the fish field (the frog itself is a cell sprite, see FROG_SPRITES):
 * out to where the fly was and back, a sticky blob at the tip.
 */
export function drawFrogTongue(ctx: CanvasRenderingContext2D, f: Frog) {
	if (!f.tongue) return;
	const G = FROG_G + FROG_KINDS.indexOf(f.kind) * 5;
	const fill = (shade: number, flag: number) => `rgb(${Math.round(clamp(shade, 0, 1) * 255)},${G},${flag})`;
	const k = Math.sin(Math.PI * clamp(f.tongue.u, 0, 1));
	const [mx, my] = frogMouth(f);
	const tx = mx + (f.tongue.tx - mx) * k;
	const ty = my + (f.tongue.ty - my) * k;
	ctx.strokeStyle = fill(0.85, FROG_TONGUE);
	ctx.lineWidth = 4.5;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(mx, my);
	ctx.lineTo(tx, ty);
	ctx.stroke();
	ctx.fillStyle = fill(0.95, FROG_TONGUE);
	ctx.beginPath();
	ctx.arc(tx, ty, 4.5, 0, Math.PI * 2);
	ctx.fill();
}

/**
 * Frog sprites, drawn cell by cell (front view, like a frog sitting on a pad looking at you):
 * E eye, H head, M mouth, B body, L pale belly / throat, K folded hind leg, F hind foot, f front foot,
 * T sticky toe pad (tree frog), W wart (toad). '.' = empty. The hop sprite kicks the hind legs out.
 */
export const FROG_SPRITES: Record<FrogKind, { sit: Array<string>; hop: Array<string>; mouthRow: number }> = {
	green: { sit: [".E...E.", "HHMMMHH", "KBLLLBK", "FKf.fKF"], hop: [".E...E.", "HHMMMHH", "KBLLLBK", ".Kf.fK.", "F.....F"], mouthRow: 1 },
	tree: { sit: ["E...E", "HMMMH", "TBLBT"], hop: ["E...E", "HMMMH", ".BLB.", "T...T"], mouthRow: 1 },
	toad: { sit: [".E...E.", "WHMMMHW", "KWLLLWK", "FKf.fKF"], hop: [".E...E.", "WHMMMHW", "KWLLLWK", ".Kf.fK.", "F.....F"], mouthRow: 1 },
	bull: {
		sit: ["..E...E..", ".HHHHHHH.", "HHMMMMMHH", "KBLLLLLBK", "FKKf.fKKF"],
		hop: ["..E...E..", ".HHHHHHH.", "HHMMMMMHH", "KBLLLLLBK", ".KKf.fKK.", "F.......F"],
		mouthRow: 2,
	},
};

/** sprite colours (0–255) per part, and the eye's pupil glyph */
export const FROG_PAINT: Record<FrogKind, { body: RGB; head: RGB; belly: RGB; leg: RGB; foot: RGB; eye: RGB; pupil: string; toe: RGB; wart: RGB }> = {
	green: {
		body: [96, 214, 70],
		head: [112, 228, 80],
		belly: [222, 236, 156],
		leg: [58, 150, 46],
		foot: [84, 178, 60],
		eye: [242, 244, 230],
		pupil: "o",
		toe: [84, 178, 60],
		wart: [70, 160, 50],
	},
	tree: {
		body: [60, 232, 120],
		head: [74, 242, 132],
		belly: [236, 240, 176],
		leg: [40, 170, 96],
		foot: [250, 150, 52],
		eye: [236, 66, 46],
		pupil: "o",
		toe: [252, 150, 50],
		wart: [60, 232, 120],
	},
	toad: {
		body: [176, 134, 82],
		head: [190, 148, 92],
		belly: [226, 206, 156],
		leg: [130, 98, 60],
		foot: [150, 114, 70],
		eye: [242, 200, 92],
		pupil: "o",
		toe: [150, 114, 70],
		wart: [118, 86, 52],
	},
	bull: {
		body: [104, 158, 58],
		head: [124, 182, 70],
		belly: [232, 226, 140],
		leg: [74, 116, 42],
		foot: [92, 136, 52],
		eye: [242, 206, 92],
		pupil: "o",
		toe: [92, 136, 52],
		wart: [80, 120, 44],
	},
};

/** where the tongue starts: the middle of the mouth row (cell size 9 × 14 assumed for the offset) */
export function frogMouth(f: Frog) {
	const sp = FROG_SPRITES[f.kind];
	return [f.x, f.y + (sp.mouthRow + 0.5 - sp.sit.length / 2) * 14] as const;
}
