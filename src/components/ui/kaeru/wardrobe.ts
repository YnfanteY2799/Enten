import { line, stamp, type Ink, type Layer, type Outfit, type Pixel } from "./sprites.ts";
import { scatter } from "@/components/ui/dither/dither.ts";

/**
 * What Kaeru wears in each palette and what drifts through the air around him.
 * Row 0 of a hat is the top of his eyes; his skull starts on row 3, between columns 9 and 16.
 */
export const WEAR = {
	/** A fox mask from the shrine stalls, pushed up. */
	fox: stamp(["V......V", "VV....VV", "VTVVVVTV", "VVVVVVVV", "VPPVVPPV", ".VVVVVV.", "..VPPV.."], 9, -3),
	/** A knotted neckerchief. */
	scarf: stamp(["CCCCCCCCCCCCCCCC", ".CCVCCVCCVCCVCC.", "...........XCCX.", "...........CC.CC", "..........CC...C"], 5, 12),
	sprout: stamp(["GG....GG", "GGG..GGG", ".GGGGGG.", "...GG...", "...GG..."], 9, -1),
	blossom: stamp(["..TT..", "TTTTTT", "TTSSTT", ".TSST.", "TTTTTT", ".T..T."], 13, -1),
	/** The tall black court hat, with gold leaf on it. */
	eboshi: stamp(["..KKKK..", ".KKKKKK.", ".KSKKKK.", ".KKKSKK.", ".KKKKKK.", "SSSSSSSS"], 9, -2),
	beret: stamp([".....XX....", "..CCCCCCC..", ".CCCCCCCCC.", "CCCCCCCCCCC", ".XXXXXXXXX."], 7, -1),
	fedora: stamp(["...KK.KK....", "..KKKKKKKK..", "..KKKKKKKK..", "..CCCCCCCC..", "KKKKKKKKKKKK"], 7, -1),
	cap: stamp(["...CCCCCC...", "..CCCEECCC..", "..CCCCCCCC..", "..XXXXXXXXXX", "........XXXX"], 7, -1),
	headphones: [
		...stamp(["......KKKKKKKKKKKKKK......", "...KKK..............KKK...", "..KK..................KK.."], 0, -2),
		...stamp(["...", "K..", "K..", "K..", "K..", "CCC", "CCC", "CCX", "CCX", "CCC"], 1, 0),
		...stamp(["...", "..K", "..K", "..K", "..K", "CCC", "CCC", "XCC", "XCC", "CCC"], 22, 0),
	],
	/** A walker's felt hat with a bent tip, and whatever grew by the road stuck in its band. */
	meadowHat: stamp(
		[
			"..KKK...............",
			".KK.KKK.............",
			".....KKKK...........",
			".....KKKKKK.........",
			"....KKKKKKKK........",
			"....KKKKKKKKKK......",
			"....TT.GVVGGTT......",
			"....TSTGVSVGTST.....",
			"KKKKTTKKVVKKKTTKKKKK",
			".KKKKKKKKKKKKKKKKKK.",
		],
		3,
		-7,
	),
	/** The same felt for walking at night: a gold band and a moon on it. */
	moonHat: stamp(
		[
			"..XXX...............",
			".XX.CCC.............",
			".....CCCC...........",
			".....CCCCCC.........",
			"....CCCCSSCC........",
			"....CCCSSCCCCC......",
			"....CCCSSCCSCC......",
			"....SSSSSSSSSSS.....",
			"CCCCCCCCCCCCCCCCCCCC",
			".XXXXXXXXXXXXXXXXXX.",
		],
		3,
		-7,
	),
	/** The straw hat of someone on the road. */
	kasa: stamp(
		[
			"..........WW..........",
			".......WWWSWWWW.......",
			"....WWWSWWWSWWWSWW....",
			".WWSWWWWSWWWWSWWWWSWW.",
			"DDDDDDDDDDDDDDDDDDDDDD",
			".......DDDDDDDD.......",
			".......DDDDDDDD.......",
		],
		2,
		-4,
	),
	goggles: stamp(["XX.KKKKKKKK.XX", ".XKCCEKKCCEKX.", "..KCCCKKCCCK..", "...KKK..KKK..."], 6, 0),
	/** Koi patches: Enten's own white on red. */
	patches: [...stamp(["EEEEE.", "EEEEEE", ".EEEE.", "..EE.."], 11, 4), ...stamp(["EE", "EE"], 7, 0), ...stamp(["KKK", ".KK"], 18, 11)],
	spiderLily: stamp(["T..TT..T", ".T.HH.T.", "T.HHHH.T", ".HHSSHH.", "..HHHH..", "....G..."], 11, -2),
	feather: stamp(["....KK", "...KKK", "..KUK.", ".KUKK.", ".KKK..", "..S..."], 13, -3),
	lilypad: stamp([".....GGGGGG.....", "..GGGGGG.GGGGG..", ".GGGGGGG.GGGGGG.", "..GGGGGGGGGGGG.."], 5, 0),
	cloud: stamp(["....VVVV....", "..VVVVVVVV..", ".VVVVVVVVVV.", "VVVVVVVVVVVV", ".UUUUUUUUUU."], 7, -2),
	/** A twisted headband, knotted at the side. */
	hachimaki: stamp(["......C.VV", "......VCC.", ".VVCVVCVV.", "VVCVVCVVC.", "VCVVCVVC.."], 8, 0),
	towel: stamp([".VVVVVVVV.", "VVVVVVVVVV", "VCCVVVVCCV", "VVVVVVVVVV", "UUUUUUUUUU"], 8, -1),
} satisfies Record<string, Array<Layer>>;

/** A lily pad with its flower, on the back and, small, on the chest. */
const LILY_PAD = ["..........", "..GGGGGG..", "GGGG.GTGGG", "GGGGGTSTGG", "..GGGGTG.."];
const LILY_PATCH = [".GG", "GTG"];

/** Long white hair: loose behind him, and one thick braid over his shoulder with flowers in it. */
const braided = (flower: Ink, tie: Ink): NonNullable<Outfit["hair"]> => {
	const ink = (rows: ReadonlyArray<string>): Array<string> => rows.map((row) => row.replace(/f/g, flower).replace(/t/g, tie));
	return {
		back: stamp(
			[
				"...UUVVVVVVVVVVVV",
				"..UVVVVVVVVVVVVVV",
				".UVVVVVVVVVVVVVVV",
				".UVVVVVVVVVVVVVVV",
				"UVVUVVVVVVVVVVVVV",
				"UVVUVVVVVVVVVVVVV",
				"UVUVVVVVVVVVVVVVV",
				"UVUVVVVVVVVVVVVVV",
				"UVVUVVVVVVVVVVVVV",
				".UVUVVVVVVVVVVVVV",
				".UVVUVVVVVVVVVVVV",
				"UVVUVVVVVVVVVVVVV",
				"UVUVVVVVVVVVVVVVV",
				".UUVUUVVVVVVVVVVV",
				"...U.UUV.........",
			],
			-2,
			2,
		),
		front: [
			...stamp(["VVVVVVVV", "VVUVVUVV", ".VV.VVU.", ".V...V.."], 9, 2),
			...stamp(["VV.", "VVV", "VVU", "VVU", "VV.", "VU.", "VU.", "V.."], 2, 3),
			// Plait over plait, each with its own shade under it.
			...stamp(ink([".UVVU.", "UVVVVU", "UVVUVU", ".UUVVU", "UVVVUU", "UVfVVU", ".UUVVU", "UVVVUU", "UVVVfU", ".UUVU.", "..tt..", ".UVVU."]), 20, 3),
		],
		away: stamp(
			ink([
				"....VVVVVVVVVVVVVVVVVV....",
				"...VVVVVVVVVVVVVVVVVVVV...",
				"...VVUVVVVVVVVVVVVVVUVV...",
				"..VVVUVVVVVVVVVVVVVVUVVV..",
				"..VVUVVVVUVVVVVVVVVVUVVV..",
				"..VVUVVVVUVVVVUVVVVVUVVV..",
				"..VVVUVVVVUVVVUVVVVUVVVV..",
				"..VVVUVVVVUVVVUVVVVUVVVV..",
				"...VVVVVVVUVVUVVVVVVVVV...",
				"...VVVVUVVVVVVVVVVUVVVV...",
				"....VVVVVVVfVVVVVVVVVV....",
				"........VVtttttVV.........",
				"..........VVVVVV..........",
				"..........VVfVV...........",
				"...........VVVV...........",
				"...........VVV............",
			]),
			0,
			2,
		),
	};
};

/** A padded collar. His chin and his throat stay free. */
const collar = (pad: Ink, seam: Ink): Array<Layer> =>
	stamp(
		["..pp..................pp..", "..ppp................ppp..", "..psppp............pppsp..", "...psspp..........ppssp..."].map((row) =>
			row.replace(/p/g, pad).replace(/s/g, seam),
		),
		0,
		9,
	);

/** Clothes, for the palettes that have them: a cloak to walk far in, and a jacket or a suit to ride fast in. */
export const OUTFITS = {
	meadowMage: { hair: braided("T", "G"), cloth: "C", shade: "X", trim: "V", front: 3, clasp: "G", emblem: ["......", "..TT..", ".TSST.", "..TT..", "..G..."] },
	moonMage: { hair: braided("A", "S"), cloth: "C", shade: "X", trim: "S", front: 3, clasp: "S", emblem: ["......", "..SS..", ".SS...", ".SS...", "..SS.."] },
	racer: { cloth: "C", shade: "X", trim: "S", front: 4, clasp: "X", band: "S", emblem: LILY_PAD, patch: LILY_PATCH, collar: collar("X", "S") },
	neonRacer: { cloth: "K", shade: "P", trim: "C", front: 5, clasp: "P", band: "C", emblem: LILY_PAD, patch: LILY_PATCH, boots: "C", collar: collar("P", "C") },
	// Short black coats for the blades. The edge, the back and the sword of each have the picture of its palette.
	koi: {
		cloth: "K",
		shade: "P",
		front: 5,
		trim: "E",
		clasp: "K",
		band: "H",
		hem: "CC.CCE.C",
		emblem: ["..........", "HH...HHH..", ".HHHEEHHP.", ".HHHHEHHH.", "HH...HH..."],
		sword: {
			pommel: "S",
			grip: "E",
			guard: "S",
			sheath: "C",
			cord: "H",
			tip: "S",
			blade: ["..V..", ".VV..", ".VVU.", ".VCU.", ".CVU.", ".VCU.", ".VVC.", ".VCU.", ".CVU.", ".VHU.", ".VCU.", ".VVC.", ".VCU.", ".CVU."],
		},
	},
	lily: {
		cloth: "K",
		shade: "P",
		front: 5,
		trim: "C",
		clasp: "K",
		band: "C",
		hem: "T.T..T.T",
		emblem: ["T..T..T", ".T.H.T.", "T.HHH.T", ".THSHT.", "...G..."],
		sword: {
			pommel: "T",
			grip: "C",
			guard: "T",
			sheath: "C",
			cord: "T",
			tip: "T",
			blade: ["T....", "TT...", ".TT..", ".KT..", ".KKT.", "..KT.", "..KT.", "..KT.", "..KT.", "..KT.", "..KT.", ".KKT.", ".KT..", ".KKT."],
		},
	},
	feather: {
		cloth: "K",
		shade: "P",
		front: 5,
		trim: "S",
		clasp: "K",
		band: "U",
		hem: "UU..UU..",
		emblem: ["......UU", "...UUVUU", "..UVVUU.", ".UVUU...", "S......."],
		sword: {
			pommel: "V",
			grip: "S",
			guard: "U",
			sheath: "K",
			cord: "S",
			tip: "U",
			blade: ["..V..", ".UV..", "UUV..", ".UVU.", "UUV..", ".UVU.", "UUV..", ".UVU.", "UUV..", ".UVU.", ".UV..", "..VU.", "..V..", "..V.."],
		},
	},
	lotus: {
		cloth: "K",
		shade: "P",
		front: 5,
		trim: "T",
		clasp: "K",
		band: "G",
		hem: "T.TT.T..",
		emblem: ["....T....", "..T.T.T..", "T.TTTTT.T", ".TTTSTTT.", "..GGGGG.."],
		sword: {
			pommel: "T",
			grip: "G",
			guard: "S",
			sheath: "K",
			cord: "T",
			tip: "G",
			blade: ["..T..", "..T..", ".GTG.", ".GSG.", "GGSGG", "GGSGG", "GGSGG", "GGSGG", ".GSG.", ".GSG.", ".GSG.", "..S..", "..S..", "..S.."],
		},
	},
	storm: {
		cloth: "K",
		shade: "P",
		front: 5,
		trim: "Y",
		clasp: "K",
		band: "C",
		hem: "YY..YY..",
		emblem: ["...VVVV..", ".VVVVVVV.", "VVVVVVVVV", "...YYY...", "..YY....."],
		sword: {
			pommel: "Y",
			grip: "V",
			guard: "Y",
			sheath: "U",
			cord: "Y",
			tip: "V",
			blade: ["...Y.", "..VY.", "..VY.", ".VY..", ".VY..", "VVYYY", ".VVVY", "..VY.", "..VY.", ".VY..", ".VY..", "VVYY.", ".VVY.", "..VY."],
		},
	},
	forge: {
		cloth: "K",
		shade: "P",
		front: 5,
		trim: "C",
		clasp: "K",
		band: "X",
		hem: "S..C..S.",
		emblem: ["..........", "UUUUUUUU..", "..UUUUUUUU", "....UUU...", "..UUUUUUU."],
		sword: {
			pommel: "U",
			grip: "W",
			guard: "U",
			sheath: "W",
			cord: "K",
			tip: "U",
			blade: [".YYY.", ".YSY.", ".SSS.", ".SCS.", ".CCU.", ".KCU.", ".KKU.", ".KKU.", ".KUU.", ".KKU.", ".KKU.", ".KUU.", ".KKU.", ".KKU."],
		},
	},
	steam: {
		cloth: "K",
		shade: "P",
		front: 5,
		trim: "A",
		clasp: "K",
		band: "V",
		hem: "A.AA..A.",
		emblem: ["..V...V..", ".V...V...", "..V...V..", "WWWWWWWWW", ".DDDDDDD."],
		sword: {
			pommel: "C",
			grip: "V",
			guard: "C",
			sheath: "D",
			cord: "V",
			tip: "C",
			blade: ["..V..", ".VVV.", ".VVA.", "VVVA.", "VVAA.", "VVVA.", "VVVA.", "VVAA.", "VVVA.", "VVVA.", "VVAA.", ".VVA."],
		},
	},
} satisfies Record<string, Outfit>;

/** The end of a living branch: it forks into a ring of twigs with leaves on it, and a lit bellflower hangs inside. */
export const crookHead = (bell: Ink, light: Ink): Array<string> =>
	[
		"......GG.......",
		".....GGWWWW....",
		"...WWWW...WWGG.",
		"..WW...D....WGG",
		".GW....D.....W.",
		"GGW...bbb....W.",
		".WW..bbbbb...D.",
		".WW..bbbbb..WD.",
		".WWW.bylyb.GG..",
		"..WWW..y..GGD..",
		"..WWWW....D....",
		".WWW...........",
	].map((row) => row.replace(/b/g, bell).replace(/[yl]/g, light));

/** The whole branch, across his back. */
const crook = (bell: Ink, light: Ink): Array<Layer> => [
	line("W", [-5, 17], [23, -5]),
	line("D", [-4, 17], [24, -5]),
	...stamp(crookHead(bell, light), 20, -16),
];

export const SLUNG = { bellCrook: crook("T", "Y"), moonCrook: crook("A", "Y") };

type Particle = {
	/** Its shapes, shown in turn as it moves. */
	shapes: ReadonlyArray<ReadonlyArray<string>>;
	count: number;
	/** Frames from one edge to the other. */
	life: number;
	/** Columns and rows it covers in its life. */
	move: Pixel;
	/** Columns it swings to each side on the way. */
	swing?: number;
	/** Shown only half of the time, like a firefly. */
	blinks?: boolean;
};

/** The air around him, from column -16 to 42 and row -12 to 20. */
const LEFT = -16;
const RIGHT = 42;
const TOP = -12;
const BOTTOM = 20;

/** Few and slow, so they set a mood and do not compete with what he does. */
function drift({ shapes, count, life, move: [mx, my], swing = 0, blinks }: Particle): (frame: number, seed: number) => Array<Layer> {
	return (frame, seed) =>
		Array.from({ length: count }, (_, index) => {
			const clock = frame + Math.floor((life * index) / count);
			const age = clock % life;
			const pick = scatter(Math.floor(clock / life) * 5 + index * 17 + seed);
			if (blinks && (age + index * 3) % 12 > 6) return [];
			const across = LEFT + pick * (RIGHT - LEFT);
			const x = mx === 0 ? across : my === 0 ? (mx > 0 ? LEFT : RIGHT) : across - mx / 2;
			const y = my === 0 ? TOP + pick * (BOTTOM - TOP) : my > 0 ? TOP : BOTTOM;
			const t = age / life;
			return stamp(shapes[Math.floor(age / 4) % shapes.length] ?? [], Math.round(x + mx * t + swing * Math.sin(age * 0.3 + index)), Math.round(y + my * t));
		}).flat();
}

const petal = (ink: Ink): ReadonlyArray<ReadonlyArray<string>> => [[ink + ink, `.${ink}`], [ink + ink], [`.${ink}`, ink + ink], [ink, ink]];

export const DRIFT = {
	petals: drift({ shapes: petal("T"), count: 4, life: 72, move: [-14, 32], swing: 2 }),
	redPetals: drift({ shapes: petal("H"), count: 3, life: 80, move: [-8, 32], swing: 2 }),
	leaves: drift({ shapes: petal("G"), count: 3, life: 76, move: [-10, 32], swing: 3 }),
	maple: drift({ shapes: [["HH.", "HSH", ".H."], [".HH", "HSS"], ["HHS"], ["H.", "SH", "H."]], count: 3, life: 80, move: [-8, 30], swing: 3 }),
	gold: drift({ shapes: [["S"], ["SS"], ["S"], ["Y"]], count: 5, life: 88, move: [4, 32], swing: 2 }),
	dye: drift({ shapes: [["C", "C"], ["C"]], count: 3, life: 40, move: [0, 32] }),
	rain: drift({ shapes: [["A", "A", "A"]], count: 6, life: 14, move: [-3, 32] }),
	notes: drift({
		shapes: [
			["CCC", "C.C", "CC."],
			["CCC", "C.C", "CC."],
			[".CC", ".C.", "CC."],
		],
		count: 2,
		life: 72,
		move: [6, -30],
		swing: 2,
	}),
	lights: drift({ shapes: [["C"], ["CC", "CC"]], count: 4, life: 96, move: [4, -30], swing: 1 }),
	lifting: drift({ shapes: petal("V"), count: 4, life: 80, move: [-18, -32], swing: 2 }),
	meteors: drift({ shapes: [["NN...", "..NN.", "....Y"]], count: 2, life: 22, move: [30, 20] }),
	fluff: drift({
		shapes: [
			["V.V", ".V.", ".N."],
			[".V.", "VVV", ".N."],
		],
		count: 3,
		life: 96,
		move: [58, 0],
		swing: 1,
	}),
	fireflies: drift({ shapes: [["Y"], ["YY", "YY"]], count: 5, life: 88, move: [10, -26], swing: 3, blinks: true }),
	streaks: drift({ shapes: [["HHHHHHHS"], ["HHHHHS"]], count: 2, life: 14, move: [58, 0] }),
	neon: drift({ shapes: [["CCCCCCCE"], ["CCCCCE"]], count: 2, life: 14, move: [-58, 0] }),
	bubbles: drift({ shapes: [["A"], [".A.", "A.A", ".A."], [".A.", "A.A", ".A."]], count: 4, life: 72, move: [3, -32], swing: 2 }),
	embers: drift({ shapes: [["S"], ["H"], ["HH"], ["S"]], count: 5, life: 40, move: [5, -32], swing: 2 }),
	steam: drift({ shapes: [["N."], [".N"]], count: 4, life: 48, move: [2, -28], swing: 2 }),
};
