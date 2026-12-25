/**
 * Kaeru's pixels, front view: a wide block of a frog, two eyes on top of it, short legs. Flat colour, no outline.
 *
 * H skin, I skin in the light, B skin in shade, F hands and feet, O the skin's darkest, L belly, E white, P eye, M mouth, '.' empty.
 * His things: W wood, D dark wood, G leaf, S gold, A water, C the palette's second colour, X that colour in shade, T pink, N the text's grey,
 * K ink, V pale paper or steel, U steel in shade, Y the light of a flame.
 */
export type KaeruPose = "sit" | "wave" | "cheer" | "hold" | "hop" | "flop" | "back" | "hang" | "hangLeft" | "hangRight";
export type KaeruEyes = "open" | "calm" | "wide" | "half" | "closed" | "happy" | "fierce" | "wink" | "crossed" | "squeezed";
/** Where the eyes point: right and down are 1. */
export type KaeruLook = readonly [x: number, y: number];
export type KaeruMouth = "smile" | "smirk" | "flat" | "sad" | "wavy" | "grit" | "open" | "laugh" | "yawn" | "blep";

export type Ink = "H" | "I" | "B" | "F" | "O" | "L" | "E" | "P" | "M" | "W" | "D" | "G" | "S" | "A" | "C" | "X" | "T" | "N" | "K" | "V" | "U" | "Y";
export type Layer = readonly [Ink, string];
export type Pixel = readonly [x: number, y: number];

/** The canvas every pose stands on, feet on its last row, so changing pose never moves the frog. A taller pose reaches over its top. */
export const KAERU_COLS = 26;
export const KAERU_ROWS = 21;
/** Screen pixels per sprite pixel. Whole, so the squares stay sharp. */
export const SCALE = 3;

const HEAD = [
	"...IIIIH..........IIIIH...",
	"..IHHHHHH........IHHHHHH..",
	"..HHHHHHH........HHHHHHH..",
	"..HHHHHHHHHHHHHHHHHHHHHH..",
	"..HHHHHHHHHHHHHHHHHHHHHH..",
	".HHHHHHHHHHHHHHHHHHHHHHHH.",
	".HHHHHHHHHHHHHHHHHHHHHHHH.",
	".HHHHHHHHHHHHHHHHHHHHHHHH.",
	".HHHHHHHHHHHHHHHHHHHHHHHH.",
	".HHHHHHHHHHHHHHHHHHHHHHHH.",
	".HHHHHHHHHHHHHHHHHHHHHHHH.",
	".BHHHHHHHHHHHHHHHHHHHHHHB.",
	"..BBBBBBBBBBBBBBBBBBBBBB..",
];

const mirrored = (rows: ReadonlyArray<string>): Array<string> => rows.map((row) => [...row].reverse().join(""));

const HANG_LEFT = [
	"....HLLLLLLLLLLLLLLLLH....",
	"...HHLLLLLLLLLLLLLLLLHH...",
	"..HHBLLLLLLLLLLLLLLLBHH...",
	"..HH.BLLLLLLLLLLLLLBHH....",
	"..FF.HBLLLLLLLLLLLBHFF....",
	"..F.HHHBBBBBBBBBBHHH.F....",
	"...HHH.......HHH..........",
	"..FFF.......FFF...........",
	".FF.FF.....FF.FF..........",
];

/** From the neck down. The head is laid over the top row when he breathes out. */
const BODIES: Record<KaeruPose, ReadonlyArray<string>> = {
	sit: [
		"...HHLLLLLLLLLLLLLLLLHH...",
		"..HHBLLLLLLLLLLLLLLLLBHH..",
		".HHHBLLLLLLLLLLLLLLLLBHHH.",
		".HHHBBLLLLLLLLLLLLLLBBHHH.",
		".HHHHBLLLLLLLLLLLLLLBHHHH.",
		".FFFFBHHBBBBBBBBBBHHBFFFF.",
		".FF.FF.FF........FF.FF.FF.",
	],
	// His left arm is up, on the right of the picture. The arm itself is `WAVING`.
	wave: [
		"...HHLLLLLLLLLLLLLLLLHH...",
		"..HHBLLLLLLLLLLLLLLLLLHH..",
		".HHHBLLLLLLLLLLLLLLLLLH...",
		".HHHBBLLLLLLLLLLLLLLBHH...",
		".HHHHBLLLLLLLLLLLLLLBHHHH.",
		".FFFFBHHBBBBBBBBBBHHBFFFF.",
		".FF.FF.FF........FF.FF.FF.",
	],
	// Both arms up.
	cheer: [
		"...HHLLLLLLLLLLLLLLLLHH...",
		"..HHLLLLLLLLLLLLLLLLLLHH..",
		"...HLLLLLLLLLLLLLLLLLLH...",
		"...HHBLLLLLLLLLLLLLLBHH...",
		".HHHHBLLLLLLLLLLLLLLBHHHH.",
		".FFFFBHHBBBBBBBBBBHHBFFFF.",
		".FF.FF.FF........FF.FF.FF.",
	],
	// Both hands in front of the belly, around whatever `held` puts there.
	hold: [
		"...HHLLLLLLLLLLLLLLLLHH...",
		"..HHHBLLLLLLLLLLLLLLBHHH..",
		"..HHHHBLLLLLLLLLLLLBHHHH..",
		".HHBHHFFLLLLLLLLLLFFHHBHH.",
		".HHBBBBFLLLLLLLLLLFBBBBHH.",
		".FFFFBHHBBBBBBBBBBHHBFFFF.",
		".FF.FF.FF........FF.FF.FF.",
	],
	// In the air: arms out, the hind legs hang down.
	hop: [
		".HHHBLLLLLLLLLLLLLLLLBHHH.",
		"FHHHBLLLLLLLLLLLLLLLLBHHHF",
		"FF..HLLLLLLLLLLLLLLLLH..FF",
		"....HHBLLLLLLLLLLLLBHH....",
		"....HHHBBBBBBBBBBBBHHH....",
		"...HHH..............HHH...",
		"...FFF..............FFF...",
		"..FF.FF............FF.FF..",
	],
	// Flat on the floor, legs out to the sides.
	flop: [".HHHBLLLLLLLLLLLLLLLLBHHH.", "FFHHHHBLLLLLLLLLLLLBHHHHFF", "FF.FFBBBBBBBBBBBBBBBBFF.FF"],
	// From behind, looking at something far away.
	back: [
		"...HHHHHHHHHHHHHHHHHHHH...",
		"..HHBHHHHBBHHHHHHHHHHBHH..",
		".HHHBHHHHBBHHHHHBBHHHBHHH.",
		".HHHBBHHHHHHHHHHBBHHBBHHH.",
		".HHHHBHHHHHHBBHHHHHHBHHHH.",
		".FFFFBHHBBBBBBBBBBHHBFFFF.",
		".FF.FF.FF........FF.FF.FF.",
	],
	// Held up by the head, legs dangling. In the other two they swing out to a side.
	hang: [
		"....HLLLLLLLLLLLLLLLLH....",
		"...HHLLLLLLLLLLLLLLLLHH...",
		"...HHBLLLLLLLLLLLLLLBHH...",
		"...HHBLLLLLLLLLLLLLLBHH...",
		"...FFHBLLLLLLLLLLLLBHFF...",
		"....F.HHBBBBBBBBBBHH.F....",
		"......HHH........HHH......",
		".....FFF..........FFF.....",
		"....FF.FF........FF.FF....",
	],
	hangLeft: HANG_LEFT,
	hangRight: mirrored(HANG_LEFT),
};

/** The raised arm, swung out and swung in, from his shoulder to past his cheek. The hand is around column 28, row 9. */
const WAVING = [
	["....F.F", "...FFFF", "...FHH.", "..BHH..", ".BHHH..", "HHHH...", "HHH...."],
	["..F.F..", "..FFFF.", "...FHH.", "...BHH.", "..BHHH.", "HHHHH..", "HHH...."],
];

/** The throat, filled up for a croak. It hangs from the chin over the body. */
const THROAT = [
	"...LLLLLLLLLLLL...",
	".LLLLLLLLLLLLLLLL.",
	"LLEELLLLLLLLLLLLLL",
	"LLELLLLLLLLLLLLLLL",
	"LLLLLLLLLLLLLLLLLL",
	".LLLLLLLLLLLLLLLL.",
	"...BBBBBBBBBBBB...",
];

/** Left column of each eye, 6 × 6 from row 1. */
const EYE_COLUMNS = [3, 17] as const;
const EYE_ROW = 1;

/** The left eye. The right one is its mirror image. */
const EYES: Record<Exclude<KaeruEyes, "open" | "calm" | "wink">, ReadonlyArray<string>> = {
	wide: [".EEEE.", "EEEEEE", "EEPPEE", "EEPPEE", "EEEEEE", ".EEEE."],
	half: ["......", "......", ".OOOO.", "..PP..", "..PP..", "......"],
	closed: ["......", "......", "......", ".PPPP.", "......", "......"],
	happy: ["......", "......", "..PP..", "..PP..", ".BBBB.", "......"],
	fierce: [".PP...", "..PPP.", "..PPP.", "..PP..", "..PP..", "......"],
	crossed: ["......", ".P..P.", "..PP..", "..PP..", ".P..P.", "......"],
	squeezed: ["......", ".PP...", "...PP.", "...PP.", ".PP...", "......"],
};

/** The open eye: a bar with a glint, moved to where he looks. At rest it is a pixel shorter. */
function openEye([x, y]: KaeruLook, calm: boolean): ReadonlyArray<string> {
	const top = y < 0 ? 0 : 1;
	return Array.from({ length: 6 }, (_, row) => {
		const at = row - top - (calm && y >= 0 ? 1 : 0);
		const bar = at < 0 || row > top + 3 ? "......" : at === 0 ? "..EP.." : "..PP..";
		return x < 0 ? `${bar.slice(1)}.` : x > 0 ? `.${bar.slice(0, 5)}` : bar;
	});
}

/** Each with its top left corner at column 7, row 8 of the head. */
const MOUTHS: Record<KaeruMouth, ReadonlyArray<string>> = {
	smile: ["..M......M..", "...MMMMMM..."],
	smirk: [".........M..", "...MMMMMM..."],
	flat: ["............", "...MMMMMM..."],
	sad: ["...MMMMMM...", "..M......M.."],
	wavy: ["...MM..MM...", "..M..MM..M.."],
	grit: ["..MMMMMMMM..", "..MEEMEEMM..", "..MMMMMMMM.."],
	open: ["....MMMM....", "....MTTM....", "....MMMM...."],
	laugh: ["..MMMMMMMM..", "..MMTTTTMM..", "...MMMMMM..."],
	yawn: ["...MMMMMM...", "..MMMMMMMM..", "..MMTTTTMM..", "...MMMMMM..."],
	blep: ["..M......M..", "...MMMMMM...", "......TT....", "......TT...."],
};

const square = (x: number, y: number, width = 1): string => `M${x} ${y}h${width}v1h${-width}z`;

/** A small drawing in ink letters with its top left corner at (left, top): one path per ink, each row's neighbours joined into one run. */
export function stamp(rows: ReadonlyArray<string>, left: number, top: number): Array<Layer> {
	const paths = new Map<Ink, string>();
	rows.forEach((row, y) => {
		for (const run of row.matchAll(/([A-Z])\1*/g)) {
			const ink = run[1] as Ink;
			paths.set(ink, (paths.get(ink) ?? "") + square(left + run.index, top + y, run[0].length));
		}
	});
	return [...paths];
}

/** Single pixels of one ink. */
export function dots(ink: Ink, pixels: ReadonlyArray<Pixel>): Layer {
	return [ink, pixels.map(([x, y]) => square(Math.round(x), Math.round(y))).join("")];
}

/** A straight line of pixels, both ends included. */
export function line(ink: Ink, [x0, y0]: Pixel, [x1, y1]: Pixel): Layer {
	const steps = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
	return dots(
		ink,
		Array.from({ length: steps + 1 }, (_, step) => [x0 + ((x1 - x0) * step) / steps, y0 + ((y1 - y0) * step) / steps] as const),
	);
}

export type KaeruBody = {
	pose: KaeruPose;
	eyes: KaeruEyes;
	look: KaeruLook;
	mouth: KaeruMouth;
	/** Rows his head sinks into his body: 1 when he has breathed out, 2 when he crouches. */
	sink: 0 | 1 | 2;
	/** Columns his head leans to a side. */
	sway: -1 | 0 | 1;
	/** His throat is full. */
	puffed: boolean;
	/** Which way the raised hand is in `wave`. */
	beat: 0 | 1;
};

/** Where his head starts. It changes with the pose, his breath and his lean. */
export function headAt({ pose, sink, sway }: Pick<KaeruBody, "pose" | "sink" | "sway">): Pixel {
	return [sway, KAERU_ROWS - BODIES[pose].length - HEAD.length + sink];
}

/** Kaeru from the neck down. */
export function drawBody({ pose, beat }: Pick<KaeruBody, "pose" | "beat">): Array<Layer> {
	const top = KAERU_ROWS - BODIES[pose].length;
	const arm = WAVING[beat] ?? [];
	return [
		...stamp(BODIES[pose], 0, top),
		...(pose === "wave" || pose === "cheer" ? stamp(arm, 23, top - 5) : []),
		...(pose === "cheer" ? stamp(mirrored(arm), -4, top - 5) : []),
	];
}

/** Kaeru's head, with row 0 at the top of his eyes. From behind it has no face. */
export function drawHead({ pose, eyes, look, mouth, puffed }: Pick<KaeruBody, "pose" | "eyes" | "look" | "mouth" | "puffed">): Array<Layer> {
	if (pose === "back") return [...stamp(HEAD, 0, 0), ...stamp(["BB....", "BB..BB", "....BB"], 10, 6)];
	const eye = (side: 0 | 1): Array<Layer> => {
		const open = eyes === "open" || eyes === "calm" || (eyes === "wink" && side === 0);
		const rows = open ? openEye(look, eyes !== "open") : EYES[eyes === "wink" ? "closed" : (eyes as keyof typeof EYES)];
		return stamp(side === 1 && !open ? mirrored(rows) : rows, EYE_COLUMNS[side], EYE_ROW);
	};
	return [...stamp(HEAD, 0, 0), ...eye(0), ...eye(1), ...stamp(MOUTHS[mouth], 7, 8), ...(puffed ? stamp(THROAT, 4, 11) : [])];
}
