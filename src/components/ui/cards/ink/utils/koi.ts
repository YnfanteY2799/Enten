import { mulberry32 } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";
import { PALETTE_LOOKS } from "./koiPalettes.ts";
import { blobPath, pairs, spots } from "./koiRig.ts";

import type { KoiPaletteId, KoiPaletteLook } from "./koiPalettes.ts";
import type { KoiPatch } from "./koiRig.ts";
import type { ClassicKoiVarietyId, KoiVarietyId, PaletteKoiVarietyId } from "./types.ts";

/** Everything the drawing needs to paint one koi. Plain data, so a variety is a record and not a component. */
export type KoiSpec = {
	id: KoiVarietyId;
	label: string;
	/** One colour is flat. Two fade from the middle of the back to both flanks. */
	base: readonly [back: string, flank?: string];
	patches: Array<KoiPatch>;
	fin: string;
	/** Colour at the base of the pectorals. Black on showa and utsuri, the `motoguro`. Defaults to `fin`. */
	finRoot?: string;
	finOpacity: number;
	/** Dark stripes on the pectoral fins, the sanke tell. */
	stripes: boolean;
	tail: string;
	/** Colour where the tail fin leaves the body. Defaults to the flank. */
	tailRoot?: string;
	tailOpacity: number;
	/** Fin ray lines: dark on pale fins, light on dark ones. */
	ray: string;
	/** Strength of the scale edges, 0 to 1. */
	scales: number;
	/** Colour of the scale edges. Defaults to dark ink. Asagi edges are pale. */
	scaleInk?: string;
	/** Strength of the gloss along the spine, 0 to 1. Metallic varieties shine more. */
	sheen: number;
	/** Light edge so a black koi does not vanish on a dark card. */
	rim: number;
};

/** Ray lines for pale and for dark fins. */
const DARK_RAY = "#5a4038";
const LIGHT_RAY = "#ffffff";

type KoiBuilder = (rng: () => number) => Omit<KoiSpec, "id">;

function palettePatches(look: KoiPaletteLook, rng: () => number): KoiSpec["patches"] {
	if (look.pattern === "cap") return [{ d: blobPath(rng, 38, 0, 5.4, 5.4, 0.04), fill: look.hi }];
	if (look.pattern === "net") return [...pairs(rng, [30], 8.4, 6.4, 3.6, look.sumi), ...pairs(rng, [-2, -16], 9.2, 9, 2.6, look.hi)];
	const back = spots(rng, 2 + Math.floor(rng() * 2), 46, -28, [8, 12], [6.5, 9.5], look.hi);
	if (look.sumi === look.hi) return back;
	// A few small spots of the palette's second ink, low on the flank, like the black spots of a sanke.
	return [...back, ...spots(rng, 2, 24, -26, [2.6, 4.4], [2.2, 3.8], look.sumi, 6)];
}

function paletteBuilder(look: KoiPaletteLook): KoiBuilder {
	return (rng) => ({
		scales: look.pattern === "net" ? 0.42 : 0.16,
		patches: palettePatches(look, rng),
		sheen: look.dark ? 0.34 : 0.4,
		rim: look.dark ? 0.22 : 0.08,
		label: look.label,
		tailOpacity: 0.88,
		finOpacity: 0.9,
		ray: look.dark ? LIGHT_RAY : DARK_RAY,
		base: look.base,
		tail: look.tail,
		stripes: false,
		fin: look.fin,
	});
}

/** The palette koi, keyed by variety id. Merged with the classic builders below. */
const PALETTE_BUILDERS = Object.fromEntries(PALETTE_LOOKS.map((look) => [look.id, paletteBuilder(look)])) as Record<PaletteKoiVarietyId, KoiBuilder>;

/**
 * How likely each palette koi is, before any favouring.
 *
 * Why small: seventeen palette koi at weight 1 sit next to classics that weigh 6 to 18, so the classics still turn up most of the time.
 * Raise this to let palette koi show up more often.
 */
const PALETTE_KOI_WEIGHT = 1;

/**
 * Multiplier for the palette koi of the palette the app is showing (`koiPalette="auto"` or an id).
 * At 6 a palette koi of weight 1 becomes 6, about a third of a kohaku.
 */
const PALETTE_FAVOUR = 6;

/** Variety id for each source palette. */
const KOI_BY_PALETTE: Record<KoiPaletteId, PaletteKoiVarietyId> = Object.fromEntries(PALETTE_LOOKS.map((look) => [look.palette, look.id])) as Record<
	KoiPaletteId,
	PaletteKoiVarietyId
>;

const RED = "#d8361f";
const BLACK = "#16161a";
const WHITE = "#f6f1e7";

/** Classic koi and their weights. Together they weigh 106. */
const CLASSIC_WEIGHTS: ReadonlyArray<[ClassicKoiVarietyId, number]> = [
	["kohaku", 18],
	["sanke", 16],
	["showa", 14],
	["ogon", 12],
	["tancho", 10],
	["asagi", 10],
	["shiro-utsuri", 8],
	["platinum", 6],
	["benigoi", 6],
	["chagoi", 6],
];

const CLASSIC_BUILDERS: Record<ClassicKoiVarietyId, (rng: () => number) => Omit<KoiSpec, "id">> = {
	kohaku: (rng) => ({
		label: "Kohaku",
		base: [WHITE, "#ece4d4"],
		patches: spots(rng, 3 + Math.floor(rng() * 2), 46, -30, [8, 12], [6.5, 10], RED),
		fin: "#f1ece0",
		finOpacity: 0.92,
		stripes: false,
		tail: "#f1ece0",
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.13,
		sheen: 0.4,
		rim: 0.06,
	}),
	sanke: (rng) => ({
		label: "Sanke",
		base: [WHITE, "#ece4d4"],
		patches: [...spots(rng, 3, 46, -26, [8, 12], [6.5, 9.5], RED), ...spots(rng, 3, 26, -26, [3, 5.5], [2.6, 4.6], BLACK, 6)],
		fin: "#f1ece0",
		finOpacity: 0.92,
		stripes: true,
		tail: "#f1ece0",
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.13,
		sheen: 0.4,
		rim: 0.06,
	}),
	showa: (rng) => ({
		label: "Showa",
		base: ["#1c1c22", "#101014"],
		patches: [...spots(rng, 3, 46, -28, [9, 14], [7, 10], RED), ...spots(rng, 2, 36, -22, [5, 8], [4.5, 7], WHITE, 4)],
		fin: "#d9d6d0",
		finRoot: BLACK,
		finOpacity: 0.92,
		stripes: false,
		tail: "#d9d6d0",
		tailRoot: BLACK,
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.2,
		sheen: 0.34,
		rim: 0.2,
	}),
	tancho: (rng) => ({
		label: "Tancho",
		base: [WHITE, "#ece4d4"],
		patches: [{ d: blobPath(rng, 38, 0, 5.4, 5.4, 0.04), fill: "#d9261c" }],
		fin: "#f1ece0",
		finOpacity: 0.92,
		stripes: false,
		tail: "#f1ece0",
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.13,
		sheen: 0.4,
		rim: 0.06,
	}),
	ogon: () => ({
		label: "Yamabuki ogon",
		base: ["#f4d36e", "#c9972a"],
		patches: [],
		fin: "#ebc65c",
		finOpacity: 0.92,
		stripes: false,
		tail: "#ebc65c",
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.24,
		sheen: 0.9,
		rim: 0.08,
	}),
	platinum: () => ({
		label: "Platinum ogon",
		base: ["#f0f3f8", "#aab3c2"],
		patches: [],
		fin: "#e3e8f0",
		finOpacity: 0.92,
		stripes: false,
		tail: "#e3e8f0",
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.2,
		sheen: 0.9,
		rim: 0.08,
	}),
	asagi: (rng) => ({
		label: "Asagi",
		base: ["#7f9fc0", "#587796"],
		patches: [...pairs(rng, [30], 8.4, 6.4, 3.6, "#e2833f"), ...pairs(rng, [-2, -16], 9.2, 9, 2.6, "#e2833f")],
		fin: "#eba26b",
		finOpacity: 0.92,
		stripes: false,
		tail: "#7f9fc0",
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.55,
		scaleInk: "#dbe6ee",
		sheen: 0.3,
		rim: 0.1,
	}),
	benigoi: () => ({
		label: "Benigoi",
		base: ["#e5502f", "#b8301d"],
		patches: [],
		fin: "#e0553a",
		finOpacity: 0.92,
		stripes: false,
		tail: "#e0553a",
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.24,
		sheen: 0.4,
		rim: 0.08,
	}),
	"shiro-utsuri": (rng) => ({
		label: "Shiro utsuri",
		base: ["#1d1d23", "#121216"],
		patches: spots(rng, 3, 44, -26, [8, 13], [6.5, 10], "#f2eee6"),
		fin: "#d9d6d0",
		finRoot: BLACK,
		finOpacity: 0.92,
		stripes: false,
		tail: "#d9d6d0",
		tailRoot: BLACK,
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.2,
		sheen: 0.34,
		rim: 0.22,
	}),
	chagoi: () => ({
		label: "Chagoi",
		base: ["#bb9057", "#8c6535"],
		patches: [],
		fin: "#a77a45",
		finOpacity: 0.92,
		stripes: false,
		tail: "#a77a45",
		tailOpacity: 0.9,
		ray: DARK_RAY,
		scales: 0.34,
		sheen: 0.36,
		rim: 0.1,
	}),
};

type Weighted = [KoiVarietyId, number];

/**
 * Every variety with its weight.
 *
 * Why the classics weigh more: they are the koi people picture, and the seventeen palette koi would drown them out if all were equal.
 * `favour` names one palette whose koi is multiplied by `PALETTE_FAVOUR`. Leave it out and nothing is favoured.
 */
function weights(favour?: KoiPaletteId): Array<Weighted> {
	const favoured = favour === undefined ? undefined : KOI_BY_PALETTE[favour];
	const palette: Array<Weighted> = PALETTE_LOOKS.map((look) => [look.id, look.id === favoured ? PALETTE_KOI_WEIGHT * PALETTE_FAVOUR : PALETTE_KOI_WEIGHT]);
	return [...CLASSIC_WEIGHTS, ...palette];
}

export const KOI_VARIETIES: ReadonlyArray<KoiVarietyId> = weights().map(([id]) => id);

/** Weighted draw: classic reds and whites turn up often, a platinum is a small event, and a palette koi is a rarer one. */
export function pickKoiVariety(rng: () => number, skip?: KoiVarietyId, favour?: KoiPaletteId): KoiVarietyId {
	const pool = weights(favour).filter(([id]) => id !== skip);
	let roll = rng() * pool.reduce((sum, [, weight]) => sum + weight, 0);
	for (const [id, weight] of pool) {
		roll -= weight;
		if (roll <= 0) return id;
	}
	return KOI_VARIETIES[Math.floor(rng() * KOI_VARIETIES.length)] ?? "kohaku";
}

const BUILDERS: Record<KoiVarietyId, (rng: () => number) => Omit<KoiSpec, "id">> = { ...CLASSIC_BUILDERS, ...PALETTE_BUILDERS };

export function makeKoi(id: KoiVarietyId, seed: number): KoiSpec {
	return { id, ...BUILDERS[id](mulberry32(seed)) };
}

/**
 * The koi for one mount: `true` draws a random variety, an id pins it, `false` leaves the pond empty.
 * A second koi never repeats the first variety.
 */
export function makeKoiSchool(seed: number, koi: boolean | KoiVarietyId, count: 1 | 2, favour?: KoiPaletteId): Array<KoiSpec> {
	if (koi === false) return [];
	const rng = mulberry32(seed ^ 0x9e3779b9);
	const first = koi === true ? pickKoiVariety(rng, undefined, favour) : koi;
	const school = [makeKoi(first, Math.floor(rng() * 2 ** 31))];
	if (count === 2) school.push(makeKoi(pickKoiVariety(rng, first, favour), Math.floor(rng() * 2 ** 31)));
	return school;
}
