import { burst, glints, notes, picture, standing, wisps } from "./acting.ts";
import { dots, line, stamp, type Ink, type Layer, type Pixel } from "./sprites.ts";

import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Rows } from "./casts.ts";

/** What Kaeru waits for in a palette. It stands to his right and starts over by itself. */
export type Timer = {
	/** Frames for one whole turn. */
	loop: number;
	/** When something happens that makes him jump. */
	alarm: readonly [from: number, to: number];
	draw: (at: number) => Array<Layer>;
};

const X = 36;

/** 20 seconds of sand, and then it turns over. */
const hourglass: Timer = {
	loop: 164,
	alarm: [158, 164],
	draw: (at) => {
		if (at >= 158) return stamp(["DD........DD", "DVVVV..VVVVD", "DSSSVVVV..VD", "DSSSSNN...VD", "DSSSVVVV..VD", "DVVVV..VVVVD", "DD........DD"], 30, 13);
		const fallen = Math.min(4, Math.floor(at / 36));
		const [a, b, c, d] = [4, 3, 2, 1].map((level) => (fallen < 5 - level ? "S" : ".")) as [string, string, string, string];
		const [h, i, j] = [4, 3, 2].map((level) => (fallen >= level ? "S" : ".")) as [string, string, string];
		const grain = fallen < 4 && at % 2 ? "S" : ".";
		return stamp(
			[
				"DDDDDDDDDD",
				".VVVVVVVV.",
				`.V${a.repeat(6)}V.`,
				`.V${b.repeat(6)}V.`,
				`..V${c.repeat(4)}V..`,
				`...V${d.repeat(2)}V...`,
				`....${fallen < 4 ? "S" : "V"}V....`,
				`...V${grain}.V...`,
				`..V.${grain}${h}.V..`,
				`.V.${i.repeat(4)}.V.`,
				`.V${j.repeat(6)}V.`,
				`.V${fallen >= 1 ? "SSSSSS" : "..SS.."}V.`,
				"DDDDDDDDDD",
			],
			31,
			8,
		);
	},
};

/** A wind chime. It is quiet until the wind comes. */
const chime: Timer = {
	loop: 120,
	alarm: [92, 100],
	draw: (at) => {
		const windy = at >= 84 && at < 116;
		const swing = windy ? Math.round(3 * Math.sin(at * 0.7)) : Math.round(0.7 * Math.sin(at * 0.15));
		return [
			line("W", [43, -5], [43, 20]),
			line("W", [34, -5], [43, -5]),
			line("N", [X, -4], [X, -2]),
			...stamp(["..CCC..", ".CEECC.", "CECCCCC", "CCCTCCC", "C.....C"], X - 3, -1),
			line("N", [X, 4], [X + Math.round(swing / 2), 8]),
			...stamp(["VVV", "VCV", "VCV", "VCV", "VVV"], X - 1 + swing, 9),
			...(windy ? notes([30, 3], at - 84) : []),
		];
	},
};

/** Water runs into a bamboo pipe until it tips over, and clack. */
const deerScarer: Timer = {
	loop: 96,
	alarm: [80, 88],
	draw: (at) => {
		const tipped = at >= 68 && at < 80;
		const [left, right] = tipped ? ([18, 8] as const) : ([10, 14] as const);
		return [
			line("G", [46, 2], [40, 5]),
			line("G", [46, 1], [40, 4]),
			...(tipped ? [] : [line("A", [39, 6 + (at % 3)], [39, 9 + (at % 3)])]),
			line("G", [29, left], [43, right]),
			line("G", [29, left + 1], [43, right + 1]),
			line("H", [30, left + 1], [42, right + 1]),
			...stamp(["DD", "DD", "DD", "DD", "DD", "DD", "DD"], 36, 14),
			...stamp([".UUUU.", "UUUUUU"], 41, 19),
			...(tipped ? [line("A", [28, 19], [28, 20]), ...burst("A", [28, 19], at - 70, 4)] : []),
			...(at >= 80 && at < 84 ? [line("N", [45, 12], [47, 10]), line("N", [46, 15], [49, 15])] : []),
		];
	},
};

/** A doll that always gets up again. */
const roly: Timer = {
	loop: 88,
	alarm: [0, 5],
	draw: (at) => {
		const lean = Math.round(4 * Math.exp(-at / 26) * Math.sin(at * 0.5));
		const rows = ["...TTTT...", "..TTTTTT..", ".TVVVVVVT.", ".TVPVVPVT.", ".TVVTTVVT.", "TTTVVVVTTT", "TTTTSSTTTT", "TTTSTTSTTT", ".TTTSSTTT.", "..XXXXXX.."];
		return rows.flatMap((row, index) => stamp([row], X - 5 + Math.round((lean * (9 - index)) / 9), 11 + index));
	},
};

/** An incense stick that burns down. */
const incense: Timer = {
	loop: 152,
	alarm: [140, 146],
	draw: (at) => {
		const height = Math.max(0, 11 - Math.floor(at / 12));
		return [
			...(height > 0
				? [line("D", [X, 14 - height], [X, 14]), dots(at % 4 < 2 ? "Y" : "H", [[X, 14 - height]]), ...wisps([X, 12 - height], at, 4)]
				: burst("N", [X, 13], at - 140, 5, 4)),
			...stamp(["S........S", "SKKKKKKKKS", ".KKSKKSKK.", ".KKKSSKKK.", "..KKKKKK..", "..S....S.."], X - 5, 15),
		];
	},
};

/** Tick, tock. */
const metronome: Timer = {
	loop: 96,
	alarm: [92, 96],
	draw: (at) => {
		const side = [-6, -4, 0, 4, 6, 4, 0, -4][Math.floor(at / 2) % 8] ?? 0;
		return [
			...stamp(
				["...WWWW...", "...WWWW...", "..WWWWWW..", "..WWVVWW..", "..WWVVWW..", ".WWWVVWWW.", ".WWWVVWWW.", ".WWWVVWWW.", "WWWWWWWWWW", "DDDDDDDDDD"],
				X - 5,
				11,
			),
			line("K", [X, 18], [X + side, 6]),
			...stamp(["SS", "SS"], X - 1 + Math.round(side * 0.6), 9),
		];
	},
};

/** The record ends, and the needle goes back. */
const record: Timer = {
	loop: 136,
	alarm: [120, 128],
	draw: (at) => {
		const over = at >= 120;
		const shine = over ? 0 : Math.floor(at / 2) % 4;
		return [
			...stamp(
				["..KKKKKKKK..", ".KKKKKKKKKK.", "KKKKCCCCKKKK", "KKKKCEECKKKK", ".KKKKKKKKKK.", "..KKKKKKKK..", "WWWWWWWWWWWW", "WWSWWWWWWSWW", "DDDDDDDDDDDD"],
				X - 6,
				12,
			),
			dots(
				"U",
				(
					[
						[32, 14],
						[35, 13],
						[39, 14],
						[36, 17],
					] as const
				).slice(shine, shine + 1),
			),
			line("S", [43, 9], over ? [43, 14] : [40, 15]),
			...(over ? [] : notes([X, 8], at, at % 60 < 30 ? 1 : -1)),
		];
	},
};

/** The light at the crossing. */
const crossing: Timer = {
	loop: 128,
	alarm: [88, 94],
	draw: (at) => {
		const go = at >= 88;
		const blinking = at >= 112 && at % 4 < 2;
		return [
			line("K", [X, 8], [X, 20]),
			line("K", [X + 1, 8], [X + 1, 20]),
			...stamp(
				[
					"KKKKKKKKK",
					"K.......K",
					"K.......K",
					"K.......K",
					"K.......K",
					"K.......K",
					"KKKKKKKKK",
					"K.......K",
					"K.......K",
					"K.......K",
					"K.......K",
					"K.......K",
					"KKKKKKKKK",
				].map((row) => row.replace(/\./g, "K")),
				X - 4,
				-4,
			),
			...(go ? [] : stamp(["..H..", ".HHH.", ".HHH.", "..H..", ".H.H."], X - 2, -3)),
			...(go && !blinking ? stamp(at % 8 < 4 ? ["..G..", ".GGG.", "G.GG.", "..G..", ".G.G."] : ["..G..", ".GGG.", ".GG.G", "..GG.", ".G..G"], X - 2, 3) : []),
		];
	},
};

/** A cassette, until it is time for the other side. */
const cassette: Timer = {
	loop: 128,
	alarm: [116, 124],
	draw: (at) => {
		const spin = at >= 116 ? 0 : Math.floor(at / 3) % 2;
		const reel = spin ? ["KEK", "EKE", "KEK"] : ["EKE", "KEK", "EKE"];
		return [
			...stamp(
				[
					"CCCCCCCCCCCCCC",
					"CVVVVVVVVVVVVC",
					"CVNNNNNVNNNVVC",
					"CVVVVVVVVVVVVC",
					"CCKKKKKKKKKKCC",
					"CCKKKKKKKKKKCC",
					"CCKKKKKKKKKKCC",
					"CCCCCCCCCCCCCC",
					"CCCXXXXXXXXCCC",
					"CCXXXXXXXXXXCC",
				],
				X - 7,
				11,
			),
			...stamp(reel, 32, 15),
			...stamp(reel, 38, 15),
			...(at >= 116 ? [] : notes([X, 8], at, 1)),
		];
	},
};

const DIGITS: Rows = [
	"EEEE.EE.EE.EEEE",
	".E.EE..E..E.EEE",
	"EEE..EEEEE..EEE",
	"EEE..EEEE..EEEE",
	"E.EE.EEEE..E..E",
	"EEEE..EEE..EEEE",
	"EEEE..EEEE.EEEE",
	"EEE..E..E..E..E",
	"EEEE.EEEEE.EEEE",
	"EEEE.EEEE..EEEE",
];
const digit = (value: number, ink: Ink, x: number, y: number): Array<Layer> => {
	const cells = DIGITS[value] ?? "";
	return stamp(
		[0, 3, 6, 9, 12].map((from) => cells.slice(from, from + 3).replace(/E/g, ink)),
		x,
		y,
	);
};

/** One minute to midnight. */
const nightClock: Timer = {
	loop: 144,
	alarm: [96, 112],
	draw: (at) => {
		const late = at >= 96;
		const shown = late ? [0, 0, 0, 0] : [2, 3, 5, 9];
		return [
			...stamp(
				["KKKKKKKKKKKKKKKKKKK", ...Array.from({ length: 7 }, () => "KKKKKKKKKKKKKKKKKKK"), "KKKKKKKKKKKKKKKKKKK", "..KK...........KK.."],
				X - 9 + (late && at < 112 && at % 2 ? 1 : 0),
				11,
			),
			...(late && at % 6 > 3 ? [] : shown.flatMap((value, index) => digit(value, late ? "H" : "C", X - 8 + index * 4 + (index > 1 ? 2 : 0), 13))),
			...(at % 8 < 4
				? [
						dots(late ? "H" : "C", [
							[X, 14],
							[X, 16],
						]),
					]
				: []),
			...(late && at < 112 ? notes([X + 6, 8], at - 96, 1) : []),
		];
	},
};

/** Slow blobs in a lamp. */
const lavaLamp: Timer = {
	loop: 126,
	alarm: [0, 0],
	draw: (at) => {
		const blob = (phase: number, size: number, ink: Ink): Array<Layer> => {
			const y = 10 + Math.round(6 * Math.sin((at / 126) * Math.PI * 2 + phase));
			return stamp(
				size > 2 ? [`.${ink}${ink}.`, ink.repeat(4), ink.repeat(4), `.${ink}${ink}.`] : [ink.repeat(2), ink.repeat(2)],
				X - Math.floor(size / 2) + (size > 2 ? -1 : 1),
				y - 1,
			);
		};
		return [
			...stamp(
				[
					"..SSSS..",
					"..VVVV..",
					".VKKKKV.",
					".VKKKKV.",
					".VKKKKV.",
					"VKKKKKKV",
					"VKKKKKKV",
					"VKKKKKKV",
					"VKKKKKKV",
					"VKKKKKKV",
					"VKKKKKKV",
					"VKKKKKKV",
					".VKKKKV.",
					".VKKKKV.",
					".VKKKKV.",
					"..SSSS..",
					".SSSSSS.",
					"SSSSSSSS",
				],
				X - 4,
				3,
			),
			...blob(0, 4, "H"),
			...blob(2.2, 2, "S"),
			...blob(4, 2, "T"),
		];
	},
};

/** A snail on its way across. */
const snail: Timer = {
	loop: 176,
	alarm: [170, 176],
	draw: (at) => {
		const x = 27 + Math.floor(at / 8);
		return [
			...stamp(["....UUUUUUUUUUUU....", "..UUUUUUUUUUUUUUUU..", ".UUGUUUUUUUUUUGUUUU."], 28, 18),
			dots("G", [
				[31, 17],
				[44, 17],
				[45, 16],
			]),
			...stamp(
				at % 16 < 8
					? ["......V.V", ".CCCC.V.V", "CCXXCCVVV", "CXCCXCVVV", ".CCCCVVV.", "VVVVVVVV."]
					: ["......V.V", ".CCCC.V.V", "CCXXCC.VV", "CXCCXCVVV", ".CCCCVVVV", ".VVVVVVV."],
				x,
				12,
			),
		];
	},
};

/** The moon, from new to full. */
const phases: Timer = {
	loop: 144,
	alarm: [112, 120],
	draw: (at) => {
		const lit = Math.min(9, Math.floor(at / 12));
		const disc = ["...KKKK...", ".KKKKKKKK.", ".KKKKKKKK.", "KKKKKKKKKK", "KKKKKKKKKK", "KKKKKKKKKK", "KKKKKKKKKK", ".KKKKKKKK.", ".KKKKKKKK.", "...KKKK..."];
		return [
			...stamp(
				disc.map((row) => [...row].map((cell, column) => (cell === "K" && column >= 10 - lit - 1 && lit > 0 ? "Y" : cell)).join("")),
				X - 5,
				3,
			),
			...(lit === 9
				? [
						dots("S", [
							[33, 6],
							[34, 6],
							[38, 9],
							[35, 10],
						]),
						...glints([X, 8], at, 10),
					]
				: []),
			line("S", [X, 13], [X, 18]),
			...stamp([".SSSSSS.", "SSSSSSSS"], X - 4, 19),
		];
	},
};

/** A kettle over a fire. */
const kettle: Timer = {
	loop: 128,
	alarm: [104, 120],
	draw: (at) => {
		const boiling = at >= 104 && at < 124;
		return [
			line("D", [29, 20], [X, 1]),
			line("D", [43, 20], [X, 1]),
			line("K", [X, 2], [X, 6]),
			...stamp(["...KKK...", ".KKKKKKK.", "KKUKKKKKK", "KKKKKKKKS", "KKKKKKK..", ".KKKKKK.."], X - 4 + (boiling && at % 2 ? 1 : 0), 6),
			...standing(at % 4 < 2 ? ["..Y....", ".YS.Y..", "YSSYSY.", "SHHSHSS", "DDWDDWD"] : ["....Y..", ".Y.YSY.", ".SYSSSY", "SSHSHHS", "DWDDWDD"], X + 0.5),
			...(at > 40 ? wisps([42, 6], at, boiling ? 6 : 2) : []),
			...(boiling ? [line("N", [43, 7], [46, 5]), line("N", [43, 8], [47, 8])] : []),
		];
	},
};

/** A candle burns down, goes out, and is lit again. */
const candle: Timer = {
	loop: 152,
	alarm: [132, 142],
	draw: (at) => {
		const height = Math.max(3, 11 - Math.floor(at / 16));
		const out = at >= 132 && at < 146;
		return [
			...stamp(
				Array.from({ length: height }, (_, row) => (row === 1 && height > 4 ? "VVVVVV" : row % 4 === 2 ? "UVVVVV" : "UVVVV.")),
				X - 3,
				18 - height,
			),
			line("K", [X - 1, 17 - height], [X - 1, 17 - height]),
			...(out
				? wisps([X - 1, 15 - height], at, 3)
				: [
						...stamp(
							picture(
								[
									["..Y.", ".YY.", "YSY.", ".S.."],
									[".Y..", ".YY.", ".YSY", "..S."],
								],
								at,
								2,
							),
							X - 3,
							13 - height,
						),
						...glints([X - 1, 14 - height], at, 7),
					]),
			...stamp(["SSSSSSSSSS", ".SSSSSSSS."], X - 5, 18),
		];
	},
};

/** Nine, eight, seven… */
const countdown: Timer = {
	loop: 128,
	alarm: [108, 118],
	draw: (at) => {
		const left = 9 - Math.floor(at / 12);
		if (left <= 0) {
			const reach = Math.min(11, 2 + (at - 108));
			const ball: Array<Pixel> = [];
			for (let y = -reach; y <= 0; y += 1) for (let x = -reach; x <= reach; x += 1) if (x * x + y * y <= reach * reach) ball.push([X + x, 20 + y]);
			return at < 122
				? [
						dots(
							"H",
							ball.map(([x, y]) => [x, y - 1]),
						),
						dots("E", ball),
					]
				: [];
		}
		const big = (DIGITS[left] ?? "").replace(/E/g, at % 12 < 11 ? "H" : "K");
		return [
			...stamp(["KKKKKKKKKKKK", ...Array.from({ length: 13 }, () => "KKKKKKKKKKKK"), "KKKKKKKKKKKK"], X - 6, 6),
			...stamp(
				[0, 3, 6, 9, 12].flatMap((from) => {
					const wide = [...big.slice(from, from + 3)].map((cell) => cell.repeat(2)).join("");
					return [wide, wide];
				}),
				X - 3,
				8,
			),
		];
	},
};

/** 99 percent, and then zero. */
const loading: Timer = {
	loop: 136,
	alarm: [112, 120],
	draw: (at) => {
		const failed = at >= 112;
		const cells = failed ? 0 : Math.min(7, Math.floor(at / 12));
		const shake = failed && at < 120 && at % 2 ? 1 : 0;
		return [
			...stamp(
				["CCCCCCCCCCCCCCCCCCC", "CKKKKKKKKKKKKKKKKKC", "CKKKKKKKKKKKKKKKKKC", "CKKKKKKKKKKKKKKKKKC", "CKKKKKKKKKKKKKKKKKC", "CCCCCCCCCCCCCCCCCCC"],
				X - 9 + shake,
				13,
			),
			...stamp(
				Array.from({ length: 2 }, () => "H.".repeat(cells)),
				X - 7,
				15,
			),
			...(failed && at % 6 < 4 ? stamp(["H...H", ".H.H.", "..H..", ".H.H.", "H...H"], X - 2, 6) : []),
			line("K", [X, 19], [X, 20]),
		];
	},
};

/** A goldfish going round its bowl. */
const bowl: Timer = {
	loop: 120,
	alarm: [96, 102],
	draw: (at) => {
		const phase = at / 60;
		const back = Math.floor(phase) % 2 === 1;
		const x = back ? 39 - (phase % 1) * 8 : 31 + (phase % 1) * 8;
		const rows = ["H.HHH.", "HHHHPH", "H.HHH."];
		const jump = at >= 96 && at < 106 ? Math.round(9 * Math.sin(((at - 96) / 10) * Math.PI)) : 0;
		return [
			...stamp(
				["..VVVVVVVV..", ".V........V.", "VAAAEAAAAAAV", "VAAAAAAAAAAV", "VAAAAAAAAAAV", "VAAAAAAAAAAV", "VAAAAAAAAAAV", ".VAAAAAAAAV.", "..VVVVVVVV.."],
				X - 6,
				12,
			),
			...stamp(back ? rows.map((row) => [...row].reverse().join("")) : rows, Math.round(x) - 1, 15 - jump),
			line("G", [40, 17], [40, 19]),
			...burst("A", [X, 13], at - 96, 3),
			...burst("A", [X, 13], at - 105, 5),
		];
	},
};

/** Candles for ghost stories: one goes out after every tale. */
const ghostCandles: Timer = {
	loop: 152,
	alarm: [118, 132],
	draw: (at) => {
		const burning = at >= 136 ? 5 : Math.max(0, 5 - Math.floor(at / 24));
		return [0, 1, 2, 3, 4].flatMap((index) => {
			const x = 29 + index * 4;
			const top = 14 + (index % 2) * 2;
			const lit = index < burning;
			return [
				...stamp(
					Array.from({ length: 21 - top }, () => "VU"),
					x,
					top,
				),
				...(lit
					? stamp((at + index) % 4 < 2 ? [".H", "HH", "YH"] : ["H.", "HH", "HY"], x, top - 3)
					: at - (4 - index) * 24 - 24 < 14
						? wisps([x, top - 2], at, 1)
						: []),
			];
		});
	},
};

/** It will hatch any moment now. */
const egg: Timer = {
	loop: 144,
	alarm: [100, 112],
	draw: (at) => {
		const hatched = at >= 100;
		const wobble = !hatched && at > 40 && at % 20 < 6 ? (at % 2 ? 1 : -1) : 0;
		const shell = hatched
			? stamp(["V..V..V.V", "VVVVVVVVV", "VVVVVVVVV", ".VVVVVVV."], X - 4, 15)
			: stamp(["...VVV...", "..VVVVV..", ".VVVVVVV.", ".VEVVVVV.", "VVVVVVVVV", "VVVVVVVVV", "VVVVVVVVV", ".UVVVVVU."], X - 4 + wobble, 11);
		const cracks: ReadonlyArray<Pixel> = [
			[X, 12],
			[X + 1, 13],
			[X, 14],
			[X - 1, 15],
			[X - 2, 14],
			[X + 2, 14],
		];
		return [
			...(hatched && at < 138 ? stamp([".KKKKK.", "KKEKEKK", "KKPKPKK", "KKKSKKK", "KKKKKKK"], X - 3, 10 + (at % 10 < 5 ? 0 : 1)) : []),
			...shell,
			...(hatched
				? []
				: [
						dots(
							"K",
							cracks.slice(0, Math.max(0, Math.floor((at - 40) / 8))).map(([x, y]) => [x + wobble, y]),
						),
					]),
			...stamp(["DWDWDWDWDWDWD", ".WDWDWDWDWDW."], X - 6, 19),
		];
	},
};

/** He counts the petals as they go. */
const petals: Timer = {
	loop: 144,
	alarm: [120, 126],
	draw: (at) => {
		const around: ReadonlyArray<Pixel> = [
			[0, -5],
			[4, -2],
			[3, 3],
			[-3, 3],
			[-4, -2],
		];
		const left = 5 - Math.floor(at / 24);
		return [
			line("G", [X, 8], [X, 20]),
			...stamp(["GG...", ".GGG.", "...G."], X - 5, 14),
			...around.flatMap(([x, y], index): Array<Layer> => {
				const age = at - (index + 1) * 24;
				if (index >= 5 - Math.max(0, left)) return stamp([".CC.", "CCCC", ".CC."], X + x - 1, 6 + y);
				return age < 24 && 7 + y + age < 21 ? stamp(["CC", ".C"], Math.round(X + x + 3 * Math.sin(age * 0.4)), 7 + y + age) : [];
			}),
			...stamp([".SS.", "SSSS", ".SS."], X - 1, 6),
		];
	},
};

/** A cloud fills a bucket. */
const rainBucket: Timer = {
	loop: 144,
	alarm: [120, 128],
	draw: (at) => {
		const level = Math.min(5, Math.floor(at / 24));
		return [
			...stamp(["...VVVVVV...", ".VVVVVVVVVV.", "VVVVVVVVVVVV", ".UUUUUUUUUU."], X - 6, -4),
			...[0, 1, 2].map((index): Layer => {
				const y = 1 + ((at * 2 + index * 5) % 12);
				return line("A", [X - 3 + index * 3, y], [X - 3 + index * 3, y + 1]);
			}),
			...stamp(
				["VAAAAAAAAV", ...Array.from({ length: 6 }, (_, row) => (5 - row < level ? "VAAAAAAAAV" : "VUUUUUUUUV")), ".VVVVVVVV."].map((row, index) =>
					index === 0 && level < 5 ? "V........V" : row,
				),
				X - 5,
				13,
			),
			...burst("A", [31, 14], at - 120, 3),
			...burst("A", [41, 14], at - 120, 6),
		];
	},
};

/** A blade cools down from white to steel, and goes back into the fire. */
const coolingBlade: Timer = {
	loop: 144,
	alarm: [120, 128],
	draw: (at) => {
		const heat: Ink = at < 30 ? "Y" : at < 60 ? "S" : at < 96 ? "H" : "U";
		return [
			...stamp([`${heat.repeat(14)}..`, `.${heat.repeat(15)}`, `${heat.repeat(13)}...`], 28, 11),
			...stamp(["KK..........KK", "KK..........KK", "WW..........WW", "WW..........WW", "WW..........WW", "WWWWWWWWWWWWWW", "WW..........WW"], 29, 14),
			...(at < 96 ? wisps([X, 9], at, at < 40 ? 5 : 2) : []),
			...(at >= 120 ? glints([X, 11], at, 9, "E") : []),
		];
	},
};

/** The tub fills up, and the duck comes up with the water. */
const duckBucket: Timer = {
	loop: 144,
	alarm: [116, 124],
	draw: (at) => {
		const level = Math.min(6, Math.floor(at / 18));
		return [
			line("G", [46, 3], [39, 6]),
			line("G", [46, 4], [39, 7]),
			...(level < 6 ? [line("A", [38, 8], [38, 19 - level])] : []),
			...stamp(["..YYY.", "..YPYS", "Y.YYY.", "YYYYYY", ".YYYY."], 31, 16 - level + (at % 12 < 6 ? 0 : 1) - (level > 0 ? 1 : 0)),
			...stamp(["WWDWWWWDWWWW", "WWDWWWWDWWWW", "KKKKKKKKKKKK", "WWDWWWWDWWWW", "WWDWWWWDWWWW", ".WDWWWWDWWW."], X - 6, 15),
			...(level >= 6 ? wisps([X, 11], at, 4) : []),
		];
	},
};

export const TIMERS: Record<EntenPalette, Timer> = {
	shu: hourglass,
	ai: chime,
	matcha: deerScarer,
	sakura: roly,
	kinzumi: incense,
	jazz: metronome,
	"jazz-night": record,
	tokyo: crossing,
	"tokyo-jazz": cassette,
	"tokyo-night": nightClock,
	"tokyo-jazz-night": lavaLamp,
	frieren: snail,
	"frieren-night": phases,
	journey: kettle,
	"journey-night": candle,
	akira: countdown,
	"akira-night": loading,
	enten: bowl,
	magatsumi: ghostCandles,
	tobimune: egg,
	koyoi: petals,
	kuregumo: rainBucket,
	mumei: coolingBlade,
	"mumei-night": duckBucket,
};
