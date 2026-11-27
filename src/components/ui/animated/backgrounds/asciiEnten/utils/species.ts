import { clamp, lerp, smoothstep } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import type { FishSpecies, KoiVariety, NewFishSpecies, RGB } from "@/components/ui/animated/backgrounds/asciiEnten/utils/types.ts";

export interface Shape {
	girth: number;
	/** fraction of length taken by the head taper */
	snout: number;
	/** 0 = rounded nose, 1 = pointed */
	point: number;
	taperFrom: number;
	/** pectoral fin: base start s, base end s, tip s, tip lateral reach */
	pec: [number, number, number, number];
	pelvic: boolean;
	/** caudal fin: upper lobe [back, lateral], lower lobe [back, lateral] */
	tail: [number, number, number, number];
	tint: RGB;
	/** fin colour (default: the body tint) */
	finTint?: RGB;
	/** body-marking colours by flag (blue channel), for species with markings */
	pattern?: Record<number, RGB>;
	/** silvery flanks: the outer body band takes the P_WHITE pattern colour */
	flank?: boolean;
}

// pattern colour flags (blue channel of the fish field)
export const P_RED = 50;

export const P_WHITE = 100;
export const P_BLACK = 150;
export const P_GOLD = 200;
export const FLAG_FIN = 255;

export const SHAPES: Record<FishSpecies, Shape> = {
	hammerhead: {
		girth: 0.092,
		snout: 0.12,
		point: 0.3,
		taperFrom: 0.36,
		pec: [0.21, 0.31, 0.43, 0.2],
		pelvic: true,
		tail: [0.24, 0.16, 0.1, 0.09],
		tint: [0.95, 0.97, 1.05],
	},
	leopard: {
		girth: 0.084,
		snout: 0.16,
		point: 0.55,
		taperFrom: 0.36,
		pec: [0.21, 0.31, 0.42, 0.17],
		pelvic: true,
		tail: [0.22, 0.14, 0.1, 0.08],
		tint: [0.92, 0.85, 0.72],
	},
	reef: {
		girth: 0.092,
		snout: 0.17,
		point: 0.8,
		taperFrom: 0.36,
		pec: [0.21, 0.31, 0.44, 0.2],
		pelvic: true,
		tail: [0.24, 0.16, 0.1, 0.09],
		tint: [0.99, 1.0, 0.97],
	},
	koi: {
		girth: 0.158,
		snout: 0.22,
		point: 0,
		taperFrom: 0.44,
		pec: [0.2, 0.27, 0.33, 0.14],
		pelvic: true,
		tail: [0.2, 0.17, 0.2, 0.17],
		tint: [1.0, 0.5, 0.2],
	},
	minnow: {
		girth: 0.085,
		snout: 0.2,
		point: 0.6,
		taperFrom: 0.4,
		pec: [0.22, 0.29, 0.35, 0.07],
		pelvic: false,
		tail: [0.15, 0.13, 0.15, 0.13],
		tint: [0.82, 0.94, 1.0],
	},
	// small spirit koi: rounded, pale, glowing
	kodama: {
		girth: 0.15,
		snout: 0.24,
		point: 0,
		taperFrom: 0.42,
		pec: [0.2, 0.27, 0.33, 0.13],
		pelvic: true,
		tail: [0.2, 0.17, 0.2, 0.17],
		tint: [0.9, 1.0, 0.97],
		finTint: [0.86, 0.98, 0.96],
	},
	// Pacific saury / mackerel pike: needle-thin, pointed beak with a yellow tip, blue back, silver flanks
	saury: {
		girth: 0.05,
		snout: 0.14,
		point: 1,
		taperFrom: 0.5,
		pec: [0.2, 0.24, 0.3, 0.04],
		pelvic: false,
		tail: [0.12, 0.09, 0.12, 0.09],
		tint: [0.42, 0.62, 1.0],
		finTint: [0.58, 0.72, 0.96],
		flank: true,
		pattern: { [P_WHITE]: [0.84, 0.9, 0.98], [P_GOLD]: [1.0, 0.82, 0.28] },
	},
	// tuna: torpedo, dark navy back, silver flanks, yellow finlets and second dorsal, tall crescent tail
	tuna: {
		girth: 0.12,
		snout: 0.16,
		point: 0.55,
		taperFrom: 0.42,
		pec: [0.22, 0.28, 0.42, 0.11],
		pelvic: false,
		tail: [0.16, 0.2, 0.16, 0.2],
		tint: [0.3, 0.44, 0.8],
		finTint: [0.36, 0.44, 0.66],
		flank: true,
		pattern: { [P_WHITE]: [0.8, 0.85, 0.92], [P_GOLD]: [1.0, 0.85, 0.24] },
	},
	// rainbow fish (the blades egg): slender, iridescent; the hue runs along the body (see rainbowRgb)
	rainbow: {
		girth: 0.14,
		snout: 0.19,
		point: 0.4,
		taperFrom: 0.42,
		pec: [0.22, 0.28, 0.37, 0.11],
		pelvic: true,
		tail: [0.2, 0.17, 0.2, 0.17],
		tint: [1, 1, 1],
		finTint: [0.92, 0.94, 1.0],
	},
	// Atlantic mackerel: streamlined, green-blue back with dark wavy tiger bars, silver flanks
	mackerel: {
		girth: 0.085,
		snout: 0.17,
		point: 0.6,
		taperFrom: 0.45,
		pec: [0.22, 0.27, 0.33, 0.06],
		pelvic: false,
		tail: [0.15, 0.14, 0.15, 0.14],
		tint: [0.4, 0.8, 0.76],
		finTint: [0.55, 0.76, 0.78],
		flank: true,
		pattern: { [P_WHITE]: [0.8, 0.88, 0.9], [P_BLACK]: [0.1, 0.17, 0.2] },
	},
	// cod: chunky, olive-brown and mottled, pale lateral line, chin barbel, three dorsal fins
	cod: {
		girth: 0.125,
		snout: 0.2,
		point: 0.25,
		taperFrom: 0.4,
		pec: [0.2, 0.26, 0.34, 0.1],
		pelvic: true,
		tail: [0.12, 0.12, 0.12, 0.12],
		tint: [0.78, 0.68, 0.46],
		finTint: [0.7, 0.62, 0.44],
		pattern: { [P_BLACK]: [0.44, 0.35, 0.21], [P_WHITE]: [0.97, 0.94, 0.82] },
	},
};

export const SPECIES_CODE: Array<FishSpecies> = ["hammerhead", "leopard", "reef", "koi", "minnow", "kodama", "saury", "tuna", "mackerel", "cod", "rainbow"];

/** fish field green channel: species ×22 (+ koi variety ×3) + 8, kept below the frog code */
export const SPECIES_STEP = 22;

export const speciesG = (sp: FishSpecies, variety = 0) => SPECIES_CODE.indexOf(sp) * SPECIES_STEP + 8 + variety * 3;

/** species drawn with the koi body (rounded fans, flowing tail, barbels) */
export const koiLike = (s: FishSpecies) => s === "koi" || s === "kodama";

export const NEW_SPECIES: Array<NewFishSpecies> = ["kodama", "saury", "tuna", "mackerel", "cod"];
export const KOI_VARIETIES: Array<KoiVariety> = ["kohaku", "sanke", "showa", "ogon", "shiro", "aka", "karasu"];

// koi body base colour per variety, and pattern colours (flag ids in the blue channel)
export const KOI_BASE: Record<KoiVariety, RGB> = {
	kohaku: [1.0, 0.97, 0.93],
	sanke: [1.0, 0.97, 0.93],
	showa: [0.26, 0.26, 0.28],
	ogon: [1.0, 0.8, 0.42],
	shiro: [1.0, 0.98, 0.96],
	aka: [0.84, 0.16, 0.11],
	karasu: [0.36, 0.36, 0.41],
};

/** fin colour per variety (translucent butterfly fins take the body colour) */
export const KOI_FIN_TINT: Partial<Record<KoiVariety, RGB>> = {
	aka: [0.92, 0.34, 0.27],
	karasu: [0.44, 0.45, 0.5],
};

export const PATTERN_TINT: Record<number, RGB> = {
	[P_RED]: [1.0, 0.36, 0.2],
	[P_WHITE]: [1.0, 0.98, 0.95],
	[P_BLACK]: [0.22, 0.22, 0.24],
	[P_GOLD]: [1.0, 0.78, 0.4],
};

export const KOI_FIN: RGB = [0.86, 0.88, 0.92];

/** Half body width as a fraction of length, s = 0 (snout) .. 1 (tail tip). */
export function bodyHalfWidth(s: number, species: FishSpecies) {
	const sh = SHAPES[species];
	const u = clamp(s / sh.snout, 0, 1);
	// rounded (koi) to pointed (reef shark) nose
	const head = lerp(Math.sqrt(u), Math.pow(u, 0.85), sh.point);
	const taper = 1 - smoothstep(sh.taperFrom, 0.9, s) * 0.84;
	return sh.girth * (lerp(0.3, 0.08, sh.point) + lerp(0.7, 0.92, sh.point) * head) * taper;
}

/** rainbow fish: body flags (blue channel) mark where along the body a cell is, in RAINBOW_BANDS bands */
export const RAINBOW_BANDS = 8;
export const rainbowFlag = (k: number) => 30 + k * 24;
export const rainbowBand = (flag: number) => clamp(Math.round((flag - 30) / 24), 0, RAINBOW_BANDS - 1);
/** a saturated-but-soft spectrum, 64 steps (no allocation per cell) */
const RAINBOW_LUT: Array<RGB> = Array.from({ length: 64 }, (_, k) => {
	const h = (k / 64) * 6;
	const x = 1 - Math.abs((h % 2) - 1);
	const [r, g, b] = h < 1 ? [1, x, 0] : h < 2 ? [x, 1, 0] : h < 3 ? [0, 1, x] : h < 4 ? [0, x, 1] : h < 5 ? [x, 0, 1] : [1, 0, x];
	// pastel a touch, so it sits with the rest of the palette
	return [0.28 + 0.72 * r, 0.28 + 0.72 * g, 0.28 + 0.72 * b];
});
/** colour at hue u (any real; wraps) */
export const rainbowRgb = (u: number): RGB => RAINBOW_LUT[(((Math.floor(u * 64) % 64) + 64) % 64)];

export const isShark = (s: FishSpecies) => s === "hammerhead" || s === "leopard" || s === "reef";
