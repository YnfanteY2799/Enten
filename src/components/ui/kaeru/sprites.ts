/**
 * Kaeru's pixels, front view: a small block of a frog, two eyes on top of it, short legs. Flat colour, no outline.
 *
 * H skin, I skin in the light, B skin in shade, F hands and feet, O the skin's darkest, L belly, E white, P eye, M mouth, '.' empty.
 * His things: W wood, D dark wood, G leaf, S gold, A water, C the palette's second colour, X that colour in shade, T pink, N the text's grey,
 * K ink, V pale paper or steel, U steel in shade, Y the light of a flame.
 */
export type KaeruPose = "sit" | "wave" | "cheer" | "hold" | "hop" | "flop" | "back" | "hang" | "hangLeft" | "hangRight" | "cling" | "clingLeft" | "clingRight";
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
	"....IIIIH........IIIIH....",
	"...IHHHHHH......IHHHHHH...",
	"...HHHHHHH......HHHHHHH...",
	"...HHHHHHHHHHHHHHHHHHHH...",
	"...HHHHHHHHHHHHHHHHHHHH...",
	"...HHHHHHHHHHHHHHHHHHHH...",
	"...HHHHHHHHHHHHHHHHHHHH...",
	"...HHHHHHHHHHHHHHHHHHHH...",
	"...HHHHHHHHHHHHHHHHHHHH...",
	"...HHHHHHHHHHHHHHHHHHHH...",
	"...BHHHHHHHHHHHHHHHHHHB...",
	"....BBBBBBBBBBBBBBBBBB....",
];

const mirrored = (rows: ReadonlyArray<string>): Array<string> => rows.map((row) => [...row].reverse().join(""));

const HANG_LEFT = [
	".....HLLLLLLLLLLLLLLH.....",
	"....HHLLLLLLLLLLLLLLHH....",
	"...HHBLLLLLLLLLLLLLBHH....",
	"...HH.BLLLLLLLLLLLBHH.....",
	"...FF.HBLLLLLLLLLBHFF.....",
	"...F.HHHBBBBBBBBHHH.F.....",
	"....HHH......HHH..........",
	"...FFF......FFF...........",
	"..FF.FF....FF.FF..........",
];

const CLING_LEFT = [
	"....HHLLLLLLLLLLLLLLHH....",
	"....HHLLLLLLLLLLLLLLHH....",
	".....HLLLLLLLLLLLLLLH.....",
	".....BLLLLLLLLLLLLBH......",
	".....HBLLLLLLLLLBHH.......",
	".....HHHBBBBBBBBHHH.......",
	"....HHH......HHH..........",
	"...FFF......FFF...........",
	"..FF.FF....FF.FF..........",
];

/** From the neck down. The head is laid over the top row when he breathes out. */
const BODIES: Record<KaeruPose, ReadonlyArray<string>> = {
	sit: [
		"....HHBLLLLLLLLLLLLBHH....",
		"...HHHBLLLLLLLLLLLLBHHH...",
		"...HHHBLLLLLLLLLLLLBHHH...",
		"...HHHBBLLLLLLLLLLBBHHH...",
		"...HHHHBLLLLLLLLLLBHHHH...",
		"...FFFBHHBBBBBBBBHHBFFF...",
		"...FF.FFF........FFF.FF...",
	],
	// His left arm is up, on the right of the picture. The arm itself is `WAVING`.
	wave: [
		"....HHBLLLLLLLLLLLLLHH....",
		"...HHHBLLLLLLLLLLLLLHH....",
		"...HHHBLLLLLLLLLLLLLH.....",
		"...HHHBBLLLLLLLLLLBHH.....",
		"...HHHHBLLLLLLLLLLBHHHH...",
		"...FFFBHHBBBBBBBBHHBFFF...",
		"...FF.FFF........FFF.FF...",
	],
	// Both arms up.
	cheer: [
		"....HHLLLLLLLLLLLLLLHH....",
		"....HHLLLLLLLLLLLLLLHH....",
		".....HLLLLLLLLLLLLLLH.....",
		".....HHBLLLLLLLLLLBHH.....",
		"...HHHHBLLLLLLLLLLBHHHH...",
		"...FFFBHHBBBBBBBBHHBFFF...",
		"...FF.FFF........FFF.FF...",
	],
	// Both hands in front of the belly, around whatever `held` puts there.
	hold: [
		"....HHBLLLLLLLLLLLLBHH....",
		"...HHHHBLLLLLLLLLLBHHHH...",
		"...HHHHBLLLLLLLLLLBHHHH...",
		"...HBHHFFLLLLLLLLFFHHBH...",
		"...HBBBBFLLLLLLLLFBBBBH...",
		"...FFFBHHBBBBBBBBHHBFFF...",
		"...FF.FFF........FFF.FF...",
	],
	// In the air: arms out, the hind legs hang down.
	hop: [
		"..HHHBLLLLLLLLLLLLLLBHHH..",
		".FHHHBLLLLLLLLLLLLLLBHHHF.",
		".FF..HLLLLLLLLLLLLLLH..FF.",
		".....HHBLLLLLLLLLLBHH.....",
		".....HHHBBBBBBBBBBHHH.....",
		"....HHH............HHH....",
		"....FFF............FFF....",
		"...FF.FF..........FF.FF...",
	],
	// Flat on the floor, legs out to the sides.
	flop: ["..HHHBLLLLLLLLLLLLLLBHHH..", ".FFHHHBLLLLLLLLLLLLBHHHFF.", ".FF.FFBBBBBBBBBBBBBBFF.FF."],
	// From behind, looking at something far away.
	back: [
		"....HHHHHHHHHHHHHHHHHH....",
		"...HHBHHHHBBHHHHHHHHBHH...",
		"...HHBHHHHBBHHHHBBHHBHH...",
		"...HHHBHHHHHHHHHBBHBHHH...",
		"...HHHBHHHHHBBHHHHHBHHH...",
		"...FFFBHHBBBBBBBBHHBFFF...",
		"...FF.FFF........FFF.FF...",
	],
	// Held up by the head, legs dangling. In the other two they swing out to a side.
	hang: [
		".....HLLLLLLLLLLLLLLH.....",
		"....HHLLLLLLLLLLLLLLHH....",
		"....HHBLLLLLLLLLLLLBHH....",
		"....HHBLLLLLLLLLLLLBHH....",
		"....FFHBLLLLLLLLLLBHFF....",
		".....F.HHBBBBBBBBHH.F.....",
		".......HHH......HHH.......",
		"......FFF........FFF......",
		".....FF.FF......FF.FF.....",
	],
	hangLeft: HANG_LEFT,
	hangRight: mirrored(HANG_LEFT),
	// The same with both arms up, holding on to what is over him.
	cling: [
		"....HHLLLLLLLLLLLLLLHH....",
		"....HHLLLLLLLLLLLLLLHH....",
		".....HLLLLLLLLLLLLLLH.....",
		".....HBLLLLLLLLLLLLBH.....",
		"......HBLLLLLLLLLLBH......",
		".......HHBBBBBBBBHH.......",
		".......HHH......HHH.......",
		"......FFF........FFF......",
		".....FF.FF......FF.FF.....",
	],
	clingLeft: CLING_LEFT,
	clingRight: mirrored(CLING_LEFT),
};

/** The raised arm, swung out and swung in, from his shoulder to past his cheek. The hand is around column 28, row 9. */
const WAVING = [
	["......F.F", ".....FFFF", ".....FHH.", "....BHH..", "...BHHH..", ".HHHHH...", "HHHH....."],
	["....F.F..", "....FFFF.", ".....FHH.", ".....BHH.", "....BHHH.", "..HHHHH..", "HHHHH...."],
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
const EYE_COLUMNS = [4, 16] as const;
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

/** Each with its top left corner at column 7, row 7 of the head. */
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

/** The inks of a sword in its sheath, from the end of the grip to the end of the sheath. */
export type Sword = {
	pommel: Ink;
	grip: Ink;
	guard: Ink;
	sheath: Ink;
	cord: Ink;
	tip: Ink /** Out of its sheath, the point up and five wide. */;
	blade: ReadonlyArray<string>;
};

/** Clothes. They are cut from the pose he is in, so they fit every one of them. */
export type Outfit = {
	cloth: Ink;
	shade: Ink;
	/** The edges at the front and the cuffs. */
	trim: Ink;
	/** Columns of his belly that each side covers. */
	front: number;
	/** What holds it together under his chin. */
	clasp: Ink;
	/** A stripe around both sleeves. */
	band?: Ink;
	/** On his back, for when he looks away. */
	emblem: ReadonlyArray<string>;
	/** The edge of the cloth, repeated as often as it takes. */
	hem?: string;
	/** At his left hip. */
	sword?: Sword;
	/** A small one on his chest. */
	patch?: ReadonlyArray<string>;
	/** His hair, with row 0 at the top of his eyes: what hangs behind him, what is around his face, and all of it from behind. */
	hair?: { back: ReadonlyArray<Layer>; front: ReadonlyArray<Layer>; away: ReadonlyArray<Layer> };
	/** It covers his legs too, and this is what his gloves and boots are made of. */
	boots?: Ink;
	/** Stands up around his chin, with row 0 at the top of his eyes. */
	collar?: ReadonlyArray<Layer>;
};

/** Rows at the end of a pose that are legs: no clothes there. */
const BARE_ROWS: Record<KaeruPose, number> = {
	sit: 2,
	wave: 2,
	cheer: 2,
	hold: 2,
	hop: 4,
	flop: 1,
	back: 2,
	hang: 4,
	hangLeft: 4,
	hangRight: 4,
	cling: 4,
	clingLeft: 4,
	clingRight: 4,
};
/** Both arms are up, and drawn on their own. */
const ARMS_UP: ReadonlySet<KaeruPose> = new Set(["cheer", "cling", "clingLeft", "clingRight"]);
/** The row of a sleeve that has the stripe, from the shoulder down and, on a raised arm, from the hand down. */
const BAND_ROW = 2;
const RAISED_BAND_ROW = 4;

/** Skin to cloth. Hands stay as they are, unless he has gloves. */
const sleeve = (row: string, { cloth, shade, boots = "F" }: Outfit): string =>
	row.replace(/[HBF]/g, (ink) => (ink === "H" ? cloth : ink === "B" ? shade : boots));

function dressed(pose: KaeruPose, outfit: Outfit): ReadonlyArray<string> {
	const { front, trim, clasp, band } = outfit;
	const rows = BODIES[pose];
	const bare = rows.length - BARE_ROWS[pose];
	const hemmed = (row: string, y: number): string => {
		const pattern = outfit.hem;
		return pattern && y === bare - 1
			? [...row].map((ink, x) => (ink === outfit.cloth && pattern[x % pattern.length] !== "." ? pattern[x % pattern.length] : ink)).join("")
			: row;
	};
	return rows.map((row, y) => {
		if (y >= rows.length - BARE_ROWS[pose]) return outfit.boots ? sleeve(row, outfit) : row;
		// The spots of his back are under the cloth.
		if (pose === "back") return hemmed(sleeve(row, { ...outfit, shade: outfit.cloth }), y);
		const from = row.indexOf("L");
		const to = row.lastIndexOf("L");
		const cut = [...row]
			.map((ink, x) => {
				const inside = Math.min(x - from, to - x);
				if (from >= 0 && inside >= 0) {
					if (y === 0 && inside >= front) return clasp;
					return inside < front ? outfit.cloth : inside === front ? trim : ink;
				}
				return band && y === BAND_ROW && (x < 6 || x > 19) && ink === "H" ? band : sleeve(ink, outfit);
			})
			.join("");
		return hemmed(cut, y);
	});
}

const raised = (arm: ReadonlyArray<string>, outfit: Outfit): Array<string> =>
	arm.map((row, y) => (outfit.band && y === RAISED_BAND_ROW ? row.replace(/H/g, outfit.band) : sleeve(row, outfit)));

/** Where his head starts. It changes with the pose, his breath and his lean. */
export function headAt({ pose, sink, sway }: Pick<KaeruBody, "pose" | "sink" | "sway">): Pixel {
	return [sway, KAERU_ROWS - BODIES[pose].length - HEAD.length + sink];
}

/** Kaeru from the neck down. */
export function drawBody({ pose, beat, outfit }: Pick<KaeruBody, "pose" | "beat"> & { outfit?: Outfit }): Array<Layer> {
	const top = KAERU_ROWS - BODIES[pose].length;
	const skin = WAVING[beat] ?? [];
	const arm = outfit ? raised(skin, outfit) : skin;
	return [
		...stamp(outfit ? dressed(pose, outfit) : BODIES[pose], 0, top),
		...(outfit?.patch && pose !== "back" && pose !== "flop" ? stamp(outfit.patch, 6, top + 1) : []),
		...(outfit && pose === "back" ? stamp(outfit.emblem, 13 - Math.floor((outfit.emblem[0]?.length ?? 0) / 2), top) : []),
		...(pose === "wave" || ARMS_UP.has(pose) ? stamp(arm, 21, top - 5) : []),
		...(ARMS_UP.has(pose) ? stamp(mirrored(arm), -4, top - 5) : []),
	];
}

/** His sword: the sheath goes behind him, the grip in front of his belly. From behind, or flat on the floor, there is no grip to see. */
export function drawSword({ pose, outfit }: { pose: KaeruPose; outfit?: Outfit }): { sheath: Array<Layer>; grip: Array<Layer> } {
	if (!outfit?.sword || pose === "flop") return { sheath: [], grip: [] };
	const { grip, pommel, guard, sheath, cord, tip } = outfit.sword;
	const top = KAERU_ROWS - BODIES[pose].length;
	return {
		sheath: [
			line(sheath, [18, top + 2], [33, top + 5]),
			line(sheath, [18, top + 3], [33, top + 6]),
			// The cord that ties it to his belt, and the cap at its end.
			dots(cord, [
				[22, top + 2],
				[22, top + 3],
				[22, top + 4],
				[23, top + 5],
			]),
			dots(tip, [
				[32, top + 5],
				[33, top + 5],
				[32, top + 6],
				[33, top + 6],
			]),
		],
		grip:
			pose === "back"
				? []
				: [
						line(grip, [9, top + 1], [15, top + 2]),
						line(grip, [9, top + 2], [15, top + 3]),
						dots(pommel, [
							[8, top + 1],
							[8, top + 2],
						]),
						dots(guard, [
							[16, top + 1],
							[16, top + 2],
							[16, top + 3],
							[16, top + 4],
						]),
					],
	};
}

/** Kaeru's head, with row 0 at the top of his eyes. From behind it has no face. */
export function drawHead({ pose, eyes, look, mouth, puffed }: Pick<KaeruBody, "pose" | "eyes" | "look" | "mouth" | "puffed">): Array<Layer> {
	if (pose === "back") return [...stamp(HEAD, 0, 0), ...stamp(["BB....", "BB..BB", "....BB"], 10, 6)];
	const eye = (side: 0 | 1): Array<Layer> => {
		const open = eyes === "open" || eyes === "calm" || (eyes === "wink" && side === 0);
		const rows = open ? openEye(look, eyes !== "open") : EYES[eyes === "wink" ? "closed" : (eyes as keyof typeof EYES)];
		return stamp(side === 1 && !open ? mirrored(rows) : rows, EYE_COLUMNS[side], EYE_ROW);
	};
	return [...stamp(HEAD, 0, 0), ...eye(0), ...eye(1), ...stamp(MOUTHS[mouth], 7, 7), ...(puffed ? stamp(THROAT, 4, 10) : [])];
}
