import { aboveGround, flip, glints, notes, picture, progress, wisps, type SceneFrame } from "./acting.ts";
import { KAERU_COLS, dots, line, stamp, type Ink, type Layer, type Pixel } from "./sprites.ts";
import { WEAR, crookHead } from "./wardrobe.ts";

import type { Flight } from "./useFlight.ts";
import type { Rows } from "./casts.ts";

/** How far into this part of the fall he is, which way he swings, and the rows between his feet and the floor. */
type Moment = Pick<Flight, "at" | "lean" | "gap">;
type Look = (moment: Moment) => Partial<SceneFrame>;

/** How he comes down from high up. What is under his feet goes in `held`: `props` and `behind` are cut off at the ground. */
export type Fall = {
	/** px/s. */
	speed?: number;
	/** px/s that he swings to each side. */
	sway?: number;
	/** He does nothing until the floor is near. */
	late?: boolean;
	open: Look;
	glide: Look;
	/** Back on his feet. */
	land: Look;
};

/** His hands when both arms are up. */
const HANDS = [-3, 28] as const;
const HAND_ROW = 8;
const MIDDLE = KAERU_COLS / 2;

const clinging = (lean: Flight["lean"]): SceneFrame["pose"] => (lean < 0 ? "clingLeft" : lean > 0 ? "clingRight" : "cling");

/** A drawing from its left half. */
const both = (half: Rows): Array<string> => half.map((row) => row + [...row].reverse().join(""));
/** Every other column: folded up. */
const folded = (rows: Rows): Array<string> => rows.map((row) => [...row].filter((_, x) => x % 2 === 0).join(""));
/** Folded, and every other row: lying on the floor. */
const flat = (rows: Rows): Array<string> => folded(rows.filter((_, y) => (rows.length - 1 - y) % 2 === 0));

/** One side up and the other down by `by` rows. It gets `by` rows taller at both ends. */
function tilted(rows: Rows, by: number): Rows {
	if (by === 0) return rows;
	const extra = Math.abs(by);
	const width = rows[0]?.length ?? 0;
	return Array.from({ length: rows.length + extra * 2 }, (_, y) =>
		Array.from({ length: width }, (_, x) => rows[y - extra - Math.round(by * ((x * 2) / (width - 1) - 1))]?.[x] ?? ".").join(""),
	);
}

/** Left where he landed, next to him. */
const dropped = (rows: Rows): Array<Layer> => stamp(flat(rows), KAERU_COLS, 21 - flat(rows).length);

type Canopy = {
	film: ReadonlyArray<Rows>;
	/** Frames per picture. */
	pace?: number;
	/** What he holds on to. */
	cord: Ink;
	/** Rows from its lower edge to where the cords start. */
	tie?: number;
	/** What flies around it. */
	around?: (at: number) => Array<Layer>;
};

/** The lower edge of what he hangs from: over the tallest hat that comes along. */
const EDGE = -7;

/** Something wide over his head that he holds on to with both hands. */
function canopy({ film, pace = 3, cord, tie = 1, around }: Canopy, air: Pick<Fall, "speed" | "sway"> = {}): Fall {
	const first = film[0] ?? [];
	const over = (rows: Rows, lean: Flight["lean"]): Array<Layer> => {
		const width = rows[0]?.length ?? 0;
		const left = Math.round(MIDDLE - width / 2) - lean;
		const rim = HANDS.map((hand) => Math.min(left + width - 3, Math.max(left + 2, hand)));
		return [
			...HANDS.map((hand, side) => line(cord, [rim[side] ?? hand, EDGE - tie + lean * (side === 0 ? -2 : 2)], [hand, HAND_ROW])),
			...stamp(tilted(rows, lean * 2), left, EDGE - rows.length + 1 - Math.abs(lean) * 2),
		];
	};
	return {
		...air,
		open: () => ({ pose: "cling", eyes: "squeezed", mouth: "grit", held: over(folded(first), 0) }),
		glide: ({ at, lean }) => ({ pose: clinging(lean), eyes: "happy", held: [...over(picture(film, at, pace), lean), ...(around?.(at) ?? [])] }),
		land: () => ({ props: dropped(first) }),
	};
}

/** Small things that he leaves behind in the air: they start at his height and are soon far above him. */
const trailing = (shapes: ReadonlyArray<Rows>, at: number, { count = 4, from = 2 }: { count?: number; from?: number } = {}): Array<Layer> =>
	Array.from({ length: count }, (_, index) => {
		const age = (at + index * 5) % 20;
		const x = MIDDLE + (((index * 13) % 37) - 18) + 2 * Math.sin(age * 0.5 + index);
		return stamp(picture(shapes, age + index), Math.round(x), Math.round(from - age * 1.6));
	}).flat();

// Leaves, for the blades. Each palette has one of its own.
const LOTUS_LEAF = both([
	".............GGGG",
	".........GGGGGGXG",
	"......GGGGGGGXGGG",
	"....GGGGGGGXXGGGG",
	"..GGGGGGGXXGGGGGX",
	".GGGGGGXXGGGGGGXG",
	"GGGGXXXGGGGGGGXGG",
	"GXXXGGGGGGGGXXGGG",
	"XXXXX..XXXXX..XXX",
]);
const MAPLE_LEAF = both([
	"................B",
	"................B",
	".............H..B",
	"......H.....HH.HB",
	"......HH....HHHHB",
	"H.....HHHH.HHHHHB",
	"HHH..HHHHHHHHHHHB",
	".HHHHHHBHHHHHBHHB",
	"..HHHHHHBBHHHHBHB",
	"HHHHHHHHHHBBHHHBB",
	".HHHBBBBHHHHBBHHB",
	"...HHHHHBBBBBBBHB",
	".HHHHHHHHHHHHHBBB",
	"..HH..HHHH.HHHHHB",
	".......HH...HH.HB",
	"........H....H..H",
]);
const GINKGO_LEAF = both([
	"..............WW",
	"..............WW",
	"............CCCW",
	"..........CCCXCC",
	".......CCCCXCCCX",
	".....CCCCXCCCXCC",
	"...CCCCXCCCCXCCX",
	".CCCCXCCCCCXCCCC",
	"CCCXCCCCCCXCCCC.",
	"CCCCCCCCCCCCCC..",
	".CC.CCCC.CCCC...",
]);
const LILY_PAD = both([
	"...............TT",
	"...........T..TTT",
	"...........TT.TST",
	"............TTTSS",
	"........GGGGGTTTT",
	"....GGGGGGGGGGGGG",
	".GGGGGGBBBBGGGGGG",
	"GGGGGGGGGGGBBBBGG",
	"BBGGGGGGGGGGGGGGG",
	"..BBBBBBBBBBBBBBB",
]);
const TARO_LEAF = both([
	"................G",
	"............GGGGX",
	"........GGGGGGGXG",
	".....GGGGGXGGGGXG",
	"...GGGGGGGGXGGXGG",
	"..GGGXGGGGGGXGXGG",
	".GGGGGXXGGGGGXGGG",
	"GGGGGGGGXXGGXGGGG",
	"GGG.GGGGGGXXGGGGG",
	"GG....GG...GGGG..",
	"G......G.....G...",
]);
const OAK_LEAF = both([
	"...............DD",
	"...............DD",
	"...........WWW.WD",
	".......WW..WWWWWD",
	"......WWWWWWDWWWD",
	".WW...WWWWWWWDWWD",
	"CWWWW..WWDWWWWDWD",
	"CWWWWWWWWWDDWWWDD",
	"CCWWDDWWWWWWDWWWD",
	".CCWWWDDDWWWWDWWD",
	"....CWWWWDDDWWDWD",
	"..SCCWW.CWWWDDWDD",
	"...SC...SCWWWWDWD",
	".........SCC.CWWD",
	"..............SCW",
]);
const BAMBOO_LEAVES = both([
	"................G",
	"...............GG",
	"....GG.........GG",
	".....GGGG.....GGB",
	"......GGGGGG..GGB",
	"........GGBGGGGGB",
	".GGGG.....GGBGGGB",
	"..GGGGGGGGGGGBGGB",
	"....GGGGBBBBGGBGB",
	"GGGGGGGGGGGGBBGGB",
	"..GGGGGBBBBBBBBBB",
	"......GGGGGGGGGGG",
]);

// What the other palettes have at hand.
const TORII_KITE = [
	"HHHHHHHHHHHHHHHHHHHHHHHH",
	"HVVVVVVVVVVVVVVVVVVVVVVH",
	"HVVVVVVVVVVVVVVVVVVVVVVH",
	"HVVHVVVVVVVVVVVVVVVVHVVH",
	"HVVHHHHHHHHHHHHHHHHHHVVH",
	"HVVVVHHHHHHHHHHHHHHVVVVH",
	"HVVVVVHHVVVHHVVVHHVVVVVH",
	"HVVVVHHHHHHHHHHHHHHVVVVH",
	"HVVVVVHHVVVVVVVVHHVVVVVH",
	"HVVVVVHHVVVVVVVVHHVVVVVH",
	"HVVVVVHHVVVVVVVVHHVVVVVH",
	"HVVVVHHHVVVVVVVVHHHVVVVH",
	"HVVVVVVVVVVVVVVVVVVVVVVH",
	"HHHHHHHHHHHHHHHHHHHHHHHH",
];
const DYED_CLOTH = [
	both([
		".........HHHHHHHH",
		".....HHHHHHHHVHHH",
		"...HHHHVHHHHVVVHH",
		"..HHHHVVVHHHHVHHH",
		".HHHHHHVHHHHHHHHH",
		"HHHVHHHHHHHVHHHHH",
		"HHVVVHHHHHVVVHHHH",
		"HHHVHHHBBHHVHHBBB",
		"HHHHBBB..BBBBB...",
		"HBBB.............",
	]),
	both([
		"............HHHHH",
		".......HHHHHHVHHH",
		"....HHHVHHHHVVVHH",
		"..HHHHVVVHHHHVHHH",
		".HHHHHHVHHHHHHHHH",
		"HHHVHHHHHHHVHHHHH",
		"HHVVVHHHHHVVVHHHH",
		"HHHVHHHHHHHVHHHHH",
		"HHHHHBBBHHHHBBBBB",
		"HBBB....BBBB.....",
	]),
];
const BLOSSOM = both([
	".........HHHH..H",
	".......HHHHHHHHH",
	"......HHHHHHHHHH",
	"..HH..HHHHHHHHTH",
	".HHHHHHHHHHHHTHH",
	"HHHHHHHTHHHHTHHH",
	"HHHHHHHHTTHTHHHT",
	"HHHHHHHHHHTTHHTH",
	".HHTTTTHHHHHTTTT",
	"..HHHHHTTTTTTTTT",
	"....HH...TT.S.SS",
	"............S..S",
]);
const SHELLAC = both([
	"............KKKKK",
	".......KKKKKKKKKK",
	"....KKKKKKUUUUKKK",
	"..KKKKUUUUKKKKKKK",
	".KKKUUKKKKKKKCCCC",
	"KKKUKKKKKKKCCCCCC",
	"KKKUKKKKKKKCCCCEE",
	"KKKUKKKKKKKCCCCCC",
	".KKKUUKKKKKKKCCCC",
	"..KKKKUUUUKKKKKKK",
	"....KKKKKKUUUUKKK",
	".......KKKKKKKKKK",
	"............KKKKK",
]);
/** From the shop on the corner: it has a rice ball on it. */
const SHOPPING_BAG = [
	both([
		".....UUUUUUUUU",
		"...UUVVVVVVVVV",
		"..UCCCCCCCCCCC",
		".UVVVVVVVVVVVV",
		".UVVVVVVVVVVVK",
		".UVVVVVVVVVVKV",
		".UVVVVVVVVVKVV",
		"UVVVVVVVVVVKVK",
		"UVVVVVVVVVKVKK",
		"UVVVUVVVVVKKKK",
		"UVVVUVVVVUVVVV",
		"UVVU.UUUUUUUUU",
		"UVVU..........",
		"UVVU..........",
	]),
	both([
		"......UUUUUUUU",
		"....UUVVVVVVVV",
		"..UUCCCCCCCCCC",
		".UVVVVVVVVVVVV",
		"UVVVVVVVVVVVVK",
		"UVVVVVVVVVVVKV",
		"UVVVVVVVVVVKVV",
		"UVVVVVVVVVVKVK",
		"UVVVVVVVVVKVKK",
		"UVVVVUVVVVKKKK",
		".UVVVUVVVUVVVV",
		".UVVU.UUUUUUUU",
		".UVVU.........",
		"UVVU..........",
	]),
];
const SKY_LANTERN = [
	both([
		"....VVVVVVVV",
		"..VVVVVVVVVV",
		".VVVVVVVVVVV",
		"VVVVVVVVVVVV",
		"VVVVVVVVVVVV",
		"VVVVVVVYYYYY",
		"VVVVVYYYYYYY",
		"VVVYYYYYYYYY",
		".VYYYYYYYSSS",
		".YYYYYYYSSSS",
		".YYYYYYSSSEE",
		"..YYYYYSSEEE",
		"..DDDDDDDDDD",
		"..........CC",
	]),
	both([
		"....VVVVVVVV",
		"..VVVVVVVVVV",
		".VVVVVVVVVVV",
		"VVVVVVVVVVVV",
		"VVVVVVVVVYYY",
		"VVVVVVYYYYYY",
		"VVVVYYYYYYYY",
		"VVYYYYYYYYYS",
		".YYYYYYYYSSS",
		".YYYYYYYSSSE",
		".YYYYYYSSSEE",
		"..YYYYYSSSEE",
		"..DDDDDDDDDD",
		"...........C",
	]),
];

/** 金墨: two fans, and he flaps. */
const FAN = [
	[
		"....KKKKKKK....",
		"..KKKSKKKKKKK..",
		".KKKKKKKSKKKKK.",
		"KKSKKKKKKKKSSKK",
		"KKKKKKSKKKKKKKK",
		"SSSW.W.W.W.WSSS",
		"...W..W.W..W...",
		"....W.W.W.W....",
		".....WWWWW.....",
		".......S.......",
	],
	["KKSKKKKKKKKSSKK", "KKKKKKSKKKKKKKK", "SSSSWW.W.WWSSSS", "....WWWWWWW....", ".......S......."],
];
const fans: Fall = {
	speed: 110,
	sway: 24,
	open: () => ({ pose: "cling", eyes: "squeezed", mouth: "grit", held: HANDS.map((hand) => line("K", [hand, HAND_ROW], [hand, -2])) }),
	glide: ({ at, lean }) => {
		const rows = picture(FAN, at, 2);
		const beat = Math.floor(at / 2) % 2 === 1;
		return {
			pose: clinging(lean),
			eyes: beat ? "squeezed" : "open",
			mouth: beat ? "grit" : "laugh",
			held: [
				...HANDS.flatMap((hand) => stamp(rows, hand - 7, HAND_ROW - rows.length + 1)),
				// The wind of every beat.
				...(beat ? HANDS.flatMap((hand) => [-5, 0, 5].map((x) => line("N", [hand + x, HAND_ROW + 3], [hand + x, HAND_ROW + 6]))) : []),
			],
		};
	},
	land: () => ({ props: HANDS.flatMap((hand, side) => stamp(FAN[1] ?? [], side === 0 ? hand - 14 : hand, 16)) }),
};

/** 抹茶: the sprout on his head turns like a rotor. */
const ROTOR = [
	["..GGGGGGG..........GGGGGGG..", ".GGGGGGGGGGG....GGGGGGGGGGG.", "...GGGGGGGGGGGGGGGGGGGGGG..."],
	["......GGGGG....GGGGG......", ".....GGGGGGGG.GGGGGGG.....", "........GGGGGGGGGG........"],
	["....GG....", "...GGGG...", "...GGGG..."],
	["......GGGGG....GGGGG......", ".....GGGGGGG.GGGGGGGG.....", "........GGGGGGGGGG........"],
];
const rotor: Fall = {
	sway: 20,
	open: () => ({ pose: "hang", eyes: "squeezed", mouth: "grit", worn: WEAR.sprout }),
	glide: ({ at, lean }) => {
		const rows = ROTOR[at % ROTOR.length] ?? [];
		return {
			pose: lean < 0 ? "hangLeft" : lean > 0 ? "hangRight" : "hang",
			look: [0, -1],
			mouth: "laugh",
			worn: [
				line("G", [12, -5], [12, 2]),
				line("G", [13, -5], [13, 2]),
				...stamp(rows, Math.round(MIDDLE - (rows[0]?.length ?? 0) / 2), -7),
				...(at % 2 ? [line("N", [-4, -8], [2, -9]), line("N", [23, -3], [29, -4])] : [line("N", [-4, -3], [2, -4]), line("N", [23, -8], [29, -9])]),
			],
		};
	},
	// It went round, and so does he.
	land: () => ({ eyes: "crossed", mouth: "wavy" }),
};

/** ジャズ: a bunch of notes, as if they were balloons. */
const BALLOONS: ReadonlyArray<{ at: Pixel; ink: Ink; rows: Rows }> = [
	{ at: [-12, -14], ink: "C", rows: ["..ccccccc", "..ccccccc", "..c.....c", "..c.....c", "..c.....c", "ccc...ccc", "ccc...ccc"] },
	{ at: [1, -19], ink: "K", rows: ["...cc...", "...ccc..", "...c.cc.", "...c..c.", "...c....", ".ccc....", "cccc....", ".cc....."] },
	{ at: [9, -12], ink: "S", rows: ["...cc...", "...ccc..", "...c.cc.", "...c..c.", ".ccc....", "cccc....", ".cc....."] },
	{ at: [18, -20], ink: "C", rows: ["...cc...", "...ccc..", "...c.cc.", "...c..c.", "...c....", ".ccc....", "cccc....", ".cc....."] },
	{ at: [28, -14], ink: "K", rows: ["..ccccccc", "..ccccccc", "..c.....c", "..c.....c", "..c.....c", "ccc...ccc", "ccc...ccc"] },
];
const balloons = (at: number, count: number): Array<Layer> =>
	BALLOONS.filter((_, index) => index % 2 === 0 || count > 3).flatMap(({ at: [x, y], ink, rows }, index) => {
		const bob = Math.round(Math.sin(at * 0.5 + index * 1.7));
		const foot = y + bob + rows.length;
		return [
			line("N", [x + 2, foot], [index * 2 < count ? HANDS[0] : HANDS[1], HAND_ROW]),
			...stamp(
				rows.map((row) => row.replace(/c/g, ink)),
				x,
				y + bob,
			),
		];
	});
const bunch: Fall = {
	sway: 40,
	open: () => ({ pose: "cling", eyes: "squeezed", mouth: "grit", held: balloons(0, 3) }),
	glide: ({ at, lean }) => ({ pose: clinging(lean), eyes: "happy", mouth: "laugh", held: balloons(at, 5) }),
	land: ({ at }) => ({ props: notes([30, 12], at * 3 + 4, 1) }),
};

/** 東京ジャズ: the bass under his feet is so loud that it carries him. */
const bass: Fall = {
	speed: 100,
	sway: 26,
	open: () => ({ pose: "hop", eyes: "squeezed", mouth: "grit", held: [line("C", [8, 23], [17, 23])] }),
	glide: ({ at, gap }) => ({
		pose: "hop",
		eyes: "happy",
		mouth: at % 4 < 2 ? "laugh" : "open",
		sway: ([-1, 0, 1, 0] as const)[Math.floor(at / 2) % 4] ?? 0,
		held: [0, 5, 10].flatMap((late, index) => {
			const age = (at * 2 + late) % 15;
			const half = 5 + age;
			const ink: Ink = index % 2 ? "H" : "C";
			const bow = Array.from(
				{ length: half * 2 },
				(_, x): Pixel => [MIDDLE - half + x, 22 + age + Math.round(3 * (1 - ((x - half + 0.5) / half) ** 2))],
			).filter(([, y]) => y < 20 + gap);
			return [dots(ink, bow), dots(ink, age < 9 ? bow.map(([x, y]) => [x, y + 1]) : [])];
		}),
	}),
	land: ({ at }) => ({ props: notes([30, 12], at * 3 + 4, 1) }),
};

/** 東京ナイト: one hand on a clear umbrella. */
const UMBRELLA = [
	"...............CC...............",
	"..........CCCCCCCCCCCC..........",
	"......CCCCAA.C....C.AACCCC......",
	"....CCAA....C......C....AACC....",
	"..CCAA.....C........C.....AACC..",
	".CAA......C..........C......AAC.",
	"CAA.......C..........C.......AAC",
	"CCC...CCCCCC...CC...CCCCCC...CCC",
	"C..CCC......CCC..CCC......CCC..C",
];
const umbrella: Fall = {
	speed: 110,
	open: () => ({
		pose: "wave",
		mirror: true,
		eyes: "squeezed",
		mouth: "grit",
		held: [line("U", [-3, -14], [-3, 12]), line("C", [-4, -14], [-4, -3]), line("C", [-2, -14], [-2, -3])],
	}),
	glide: ({ at, lean }) => ({
		pose: "wave",
		mirror: true,
		look: [-1, -1],
		mouth: "smile",
		sway: lean,
		behind: [line("U", [-3, -14], [-3, 13]), line("U", [-3, 14], [-1, 14])],
		held: [
			...stamp(tilted(UMBRELLA, lean), -16, -15 - Math.abs(lean)),
			// The rain is faster than he is.
			dots(
				"A",
				[-15, -6, 5, 14]
					.flatMap((x, index): Array<Pixel> => {
						const y = -18 - ((at * 2 + index * 5) % 9);
						return [
							[x, -y - 24],
							[x, -y - 25],
						];
					})
					.filter(([, y]) => y < 16),
			),
		],
	}),
	// Folded up.
	land: () => ({ props: [line("C", [27, 19], [37, 19]), line("C", [26, 20], [38, 20]), line("U", [39, 20], [43, 20]), line("U", [43, 18], [43, 19])] }),
};

/** 東京ジャズナイト: he plays straight down, and it holds him up. */
const HORN = [
	"....SS.....",
	"....YS.....",
	"....YS.....",
	"..SSYSSS...",
	".SS.YS.SS..",
	".S.UYSU.S..",
	".S.UYSU.S..",
	".SS.YS.SS..",
	"..SSYSSS...",
	"....YS.....",
	"....YS.....",
	"...YYSS....",
	"...YYSS....",
	"..YYYSSS...",
	".YYYYSSSS..",
	"YYYYYSSSSS.",
];
const horn: Fall = {
	speed: 110,
	sway: 24,
	open: () => ({ pose: "hold", eyes: "closed", puffed: true, mouth: "flat", held: stamp(HORN, 8, 10) }),
	glide: ({ at, gap }) => {
		const blast = at % 6 < 4;
		// Near the floor he has to lift it.
		const top = Math.min(blast ? 10 : 9, 5 + gap);
		return {
			pose: "hold",
			eyes: blast ? "closed" : "open",
			puffed: blast,
			mouth: "open",
			held: [
				...stamp(HORN, 8, top),
				...(blast && gap > 14 ? [-7, -3, 2, 6].map((x, index) => line("Y", [13 + x, 28 + (at % 2)], [13 + x * 1.5, 31 + (index % 2) * 2 + (at % 2)])) : []),
				...(gap > 14 ? [0, 8] : []).flatMap((late, index) => {
					const age = (at + late) % 16;
					return stamp(
						index ? [".CC", ".C.", "CC."] : ["CCC", "C.C", "CC."],
						MIDDLE + (index ? 1 : -1) * (5 + age),
						27 + Math.round(4 * Math.sin(age * 0.4)) - Math.floor(age / 3),
					);
				}),
			],
		};
	},
	land: ({ at }) => ({ eyes: "happy", props: notes([30, 12], at * 3 + 4, 1) }),
};

/** An ellipse of `count` points, `turn` along its way. */
const ring = ([x, y]: Pixel, [rx, ry]: Pixel, count: number, turn = 0): Array<Pixel> =>
	Array.from({ length: count }, (_, index) => {
		const angle = ((index + turn) / count) * Math.PI * 2;
		return [x + rx * Math.cos(angle), y + ry * Math.sin(angle)];
	});

type Magic = { outer: Ink; inner: Ink; bell: Ink; marks: ReadonlyArray<Rows>; rising: ReadonlyArray<Rows> };
/** 葬送: he lifts his staff, and a circle under his feet lets him down as slowly as a petal. */
function spell({ outer, inner, bell, marks, rising }: Magic): Fall {
	/** His staff, upright in his hand, and the bell in it lit up. */
	const lifted = (at: number): Partial<SceneFrame> => ({
		pose: "wave",
		mirror: true,
		slung: [],
		behind: [line("W", [-3, 1], [-3, 20]), line("D", [-2, 1], [-2, 20])],
		held: [...stamp(flip(crookHead(bell, "Y")), -16, -10), ...glints([-10, -3], at, 9)],
	});
	return {
		speed: 80,
		sway: 12,
		open: () => {
			const { held = [], ...rest } = lifted(0);
			return { ...rest, eyes: "closed", mouth: "flat", held: [...held, dots(inner, ring([MIDDLE, 25], [8, 2], 30))] };
		},
		glide: ({ at, gap }) => {
			const { held = [], ...rest } = lifted(at);
			// It comes to rest on the ground.
			const under = Math.min(26, 17 + gap);
			const grown = Math.min(1, 0.6 + at * 0.1);
			return {
				...rest,
				eyes: at % 40 < 26 ? "closed" : "calm",
				mouth: "smile",
				held: [
					...held,
					dots(outer, ring([MIDDLE, under], [20 * grown, 5 * grown], 90)),
					dots(inner, ring([MIDDLE, under], [14 * grown, 3.2 * grown], 22, at * 0.25)),
					...ring([MIDDLE, under], [20 * grown, 5 * grown], 5, at * 0.06).flatMap(([x, y], index) =>
						stamp(marks[index % marks.length] ?? [], Math.round(x) - 2, Math.round(y) - 1),
					),
					...[0, 1, 2, 3, 4, 5].flatMap((index) => {
						const age = (at + index * 4) % 24;
						return stamp(picture(rising, age + index), Math.round(MIDDLE + ((index * 11) % 41) - 20), Math.round(under - 3 - age * 1.3));
					}),
				],
			};
		},
		// The circle runs out over the ground.
		land: ({ at }) => ({ ...lifted(at), eyes: "happy", props: [dots(outer, ring([MIDDLE, 19], [20 + at * 5, 3], 70 - at * 14).filter(aboveGround))] }),
	};
}

/** 旅路: a dandelion in each hand, and some of it stays in the air. */
const clock = ([x, y]: Pixel, at: number): Array<Layer> => [
	...Array.from({ length: 12 }, (_, index) => index)
		.filter((index) => index >= at / 12)
		.flatMap((index) => {
			const angle = index * 0.5236;
			const tip: Pixel = [Math.round(x + 6.5 * Math.cos(angle)), Math.round(y + 6.5 * Math.sin(angle))];
			return [line("N", [x, y], tip), ...stamp([".V.", "VEV", ".V."], tip[0] - 1, tip[1] - 1)];
		}),
	...stamp(["WWW", "WSW", "WWW"], x - 1, y - 1),
];
const dandelions: Fall = {
	speed: 90,
	sway: 48,
	open: () => ({ pose: "cling", eyes: "squeezed", mouth: "grit", held: HANDS.map((hand) => line("G", [hand, HAND_ROW], [hand, -6])) }),
	glide: ({ at, lean }) => ({
		pose: clinging(lean),
		eyes: "happy",
		held: [
			...HANDS.flatMap((hand, side) => {
				const top: Pixel = [hand + (side ? 3 : -3) - lean * 2, -8 + (side ? lean : -lean)];
				return [line("G", [hand, HAND_ROW + 3], top), ...clock(top, at)];
			}),
			...trailing(
				[
					["V.V", ".V.", ".N."],
					[".V.", "VVV", ".N."],
				],
				at,
				{ count: 3, from: -12 },
			),
		],
	}),
	land: () => ({ props: HANDS.flatMap((hand, side) => [line("G", [hand + (side ? 2 : -2), 20], [hand + (side ? 9 : -9), 18])]) }),
};

/** アキラ: one arm grows until it has the ground. */
type Limb = {
	/** Repeated from his shoulder down, twelve wide. */
	pieces: Rows;
	shoulder: Rows;
	/** On the ground. */
	hand: Rows;
};
const ARM_LEFT = 19;
const SHOULDER_ROW = 12;
const GIANT: Limb = {
	shoulder: ["..CCCC......", ".CCCCCCC....", ".CCCCCCCCC..", ".XCXCCXCXCC.", "..HXHHXHHXH."],
	pieces: [".BHHHHHIIH..", ".BHHHHHIIHH.", ".BHHHHHHIHH.", "..BHHHHHHHH.", "..BBHHHHHHH.", "..BHHHHHHH..", ".BHHHHHIHH..", ".BHHHHIIHH.."],
	hand: [
		"........BHHHHHHHIH........",
		".......BHHHHHHHHHIH.......",
		".....BHHHHHHHHHHHHIHH.....",
		"...BHHHHBHHHHHHHBHHHHIH...",
		".BHHHHB.BHHH.BHHH.BHHHHIH.",
		"FFFFFF..BHHH.BHHH..FFFFFFF",
		"FFFFFFFFFFFFFFFFFFFFFFFFFF",
		".FFFF.FFFFFF.FFFFFF.FFFFF.",
	],
};
const MACHINE: Limb = {
	shoulder: ["..KKKK......", ".KKCCKKK....", ".KKKKKKKKK..", "..PPPPPPPPP.", ".CCCCCCCCCC."],
	pieces: [".KKKKKKKKKK.", ".KUKKKKKKPK.", ".KUKKCCKKPK.", ".KUKKCCKKPK.", ".KUKKKKKKPK.", ".KKKKKKKKKK.", "...PUUUUP...", "..CCCCCCCC.."],
	hand: [
		".......KKKKKKKKKKKK.......",
		"......KKUKKCCCCKKPKK......",
		"....KKKKKKKCEECKKKKKKK....",
		"..KKKUKPKKKKCCKKKKPKKUKK..",
		".KKUKKP.KKUK..KKUK.PKKUKK.",
		".KKKK...KKKK..KKKK...KKKK.",
		"CCCCCC.CCCCC..CCCCC.CCCCCC",
		"CCCCCC.CCCCC..CCCCC.CCCCCC",
	],
};
/** The arm, its hand `gap` rows under his feet. `beat` moves the light along it. */
function limb({ pieces, shoulder, hand }: Limb, gap: number, beat = 0): Array<Layer> {
	const wrist = 21 + gap - hand.length;
	const start = SHOULDER_ROW + shoulder.length;
	return stamp(
		[...shoulder, ...Array.from({ length: Math.max(0, wrist - start) }, (_, row) => pieces[(row + beat) % pieces.length] ?? "")],
		ARM_LEFT,
		SHOULDER_ROW,
	).concat(stamp(hand, ARM_LEFT + 6 - 13, Math.max(wrist, start - 2)));
}
const arm = (look: Limb, spark: Ink): Fall => ({
	speed: 150,
	sway: 0,
	late: true,
	open: ({ gap }) => ({
		pose: "hang",
		eyes: "fierce",
		mouth: "grit",
		held: [...limb(look, Math.round(gap * 0.55)), line(spark, [28, 8], [31, 5]), line(spark, [33, 12], [37, 11]), line(spark, [33, 16], [37, 18])],
	}),
	glide: ({ at, gap }) => ({
		pose: "hang",
		eyes: "fierce",
		mouth: at < 3 ? "grit" : "smirk",
		held: [
			...limb(look, gap, at * 2),
			// It hits the floor.
			...(at < 3 ? [line("N", [6 - at * 4, 20 + gap], [10 - at * 4, 18 + gap]), line("N", [40 + at * 4, 18 + gap], [44 + at * 4, 20 + gap])] : []),
		],
	}),
	// Then it is an arm again.
	land: ({ at }) => {
		const size = 1 - progress(at, 0, 3);
		return {
			eyes: at < 2 ? "squeezed" : "happy",
			mouth: at < 2 ? "grit" : "smirk",
			props: size > 0.6 ? stamp(look.hand, 16, 13) : size > 0.3 ? stamp(folded(look.hand), 20, 13) : [],
		};
	},
});

/** How he comes down in each palette. */
export const FALLS = {
	kite: canopy(
		{
			film: [TORII_KITE],
			cord: "N",
			// Its tails stream up over it.
			around: (at) =>
				[3, 22].map((x, side) =>
					dots(
						"H",
						Array.from({ length: 12 }, (_, step): Pixel => [x + 1.6 * Math.sin(step * 0.6 + at + side), -21 - step]),
					),
				),
		},
		{ sway: 44 },
	),
	cloth: canopy({ film: DYED_CLOTH, cord: "B" }),
	rotor,
	blossom: canopy(
		{ film: [BLOSSOM], cord: "G", tie: 3, around: (at) => trailing([["TT", ".T"], ["TT"], [".T", "TT"]], at, { from: -12 }) },
		{ speed: 95, sway: 48 },
	),
	fans,
	bunch,
	record: canopy({
		film: [SHELLAC],
		cord: "N",
		tie: 6,
		// The light goes round in the groove.
		around: (at) => [
			dots(
				"V",
				[0, 0.2, 0.4, Math.PI, Math.PI + 0.2, Math.PI + 0.4].map(
					(angle): Pixel => [12.5 + 13 * Math.cos(at * 0.5 + angle), -13 + 4.4 * Math.sin(at * 0.5 + angle)],
				),
			),
			...notes([34, -14], at, 1),
		],
	}),
	bag: canopy({ film: SHOPPING_BAG, cord: "U", tie: 0 }, { sway: 46 }),
	bass,
	umbrella,
	horn,
	flowerSpell: spell({ outer: "S", inner: "G", bell: "T", marks: [[".TTT.", "TTSTT", ".TTT."]], rising: [["TT", ".T"], ["V"], [".T", "TT"]] }),
	moonSpell: spell({ outer: "C", inner: "Y", bell: "A", marks: [["..Y..", ".YEY.", "..Y.."]], rising: [["Y"], [".Y.", "YEY", ".Y."], ["C"]] }),
	dandelions,
	skyLantern: canopy({ film: SKY_LANTERN, cord: "D", tie: 1, around: (at) => trailing([["S"], ["Y"]], at, { from: -6 }) }, { speed: 85, sway: 22 }),
	giantArm: arm(GIANT, "S"),
	machineArm: arm(MACHINE, "C"),
	// 侍: every blade has its leaf.
	lotusLeaf: canopy({ film: [LOTUS_LEAF], cord: "G", around: (at) => trailing([["A", "A"], ["A"]], at, { from: -8 }) }, { speed: 100, sway: 54 }),
	mapleLeaf: canopy(
		{ film: [MAPLE_LEAF], cord: "B", tie: 3, around: (at) => trailing([["HH", ".H"], ["HH"], ["H"]], at, { from: -14 }) },
		{ speed: 105, sway: 62 },
	),
	ginkgoLeaf: canopy(
		{
			film: [GINKGO_LEAF],
			cord: "X",
			tie: 2,
			around: (at) =>
				trailing(
					[
						[".KK", "KU.", "S.."],
						["KK.", ".UK"],
					],
					at,
					{ count: 3, from: -12 },
				),
		},
		{ speed: 105, sway: 62 },
	),
	lilyPad: canopy(
		{ film: [LILY_PAD], cord: "G", around: (at) => trailing([["A"], [".A.", "A.A", ".A."]], at, { count: 3, from: -10 }) },
		{ speed: 95, sway: 48 },
	),
	taroLeaf: canopy(
		{
			film: [TARO_LEAF],
			cord: "G",
			tie: 3,
			around: (at) => [
				...trailing([["A", "A"]], at, { count: 5, from: -12 }),
				...(at % 14 < 2 ? [line("Y", [32, -26], [28, -20]), line("Y", [28, -20], [31, -19]), line("Y", [31, -19], [27, -13])] : []),
			],
		},
		{ speed: 100, sway: 54 },
	),
	oakLeaf: canopy(
		{ film: [OAK_LEAF], cord: "D", tie: 4, around: (at) => trailing([["S"], ["CC"], ["Y"]], at, { count: 7, from: -8 }) },
		{ speed: 110, sway: 58 },
	),
	bambooLeaf: canopy(
		{ film: [BAMBOO_LEAVES], cord: "G", tie: 2, around: (at) => [...wisps([2, -16], at, 3), ...wisps([22, -16], at + 7, 3)] },
		{ speed: 100, sway: 54 },
	),
} satisfies Record<string, Fall>;
