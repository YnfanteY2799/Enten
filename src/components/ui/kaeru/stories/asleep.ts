import { between, breathe, floating, stars, sun, type Scene, type SceneFrame, type Stage } from "../acting.ts";
import { dots, stamp, type Layer, type Pixel } from "../sprites.ts";

import type { DreamWay } from "../casts.ts";

/** The bubble at his nose, as he breathes in. */
const SNORE = [["A"], ["AA", "AA"], [".AA.", "AEAA", "AAAA", ".AA."], [".AAAA.", "AEEAAA", "AEAAAA", "AAAAAA", "AAAAAA", ".AAAA."]];
const NIGHTCAP = stamp(
	["......CCCC......", "....CCCCCCCC....", "...CCCXCCCXCCC..", "..CCXCCCXCCCCCC.", "..VVVVVVVVVV.CCC", "..VVVVVVVVVV..VV", "..............VV"],
	6,
	-2,
);

const snores = (frame: number): Array<Layer> =>
	[0, 20].flatMap((delay) => {
		const at = (frame + delay) % 40;
		return at > 34
			? []
			: stamp(
					at < 12 ? ["NNN", ".N.", "NNN"] : ["NNNNN", "...N.", "..N..", ".N...", "NNNNN"],
					27 + Math.floor(at / 6) + Math.round(Math.sin(at * 0.3)),
					1 - Math.floor(at / 3),
				);
	});

/** Asleep, with the bubble drawn `open` or not. */
function sleep(frame: number, bubble = true): Partial<SceneFrame> {
	const sink = breathe(frame, 32);
	const size = sink ? 1 : Math.min(4, 1 + Math.floor((frame % 32) / 4));
	return {
		eyes: "closed",
		mouth: sink ? "flat" : "smile",
		sink,
		worn: NIGHTCAP,
		slung: [],
		held: bubble ? stamp(SNORE[size - 1] ?? [], 16, 9 + sink) : [],
		props: snores(frame),
		busy: true,
	};
}

const CLOUD = [
	"....VVVVVVVVVV......",
	"..VVVVVVVVVVVVVVV...",
	".VVVVVVVVVVVVVVVVVV.",
	"VVVVVVVVVVVVVVVVVVVV",
	"VVVVVVVVVVVVVVVVVVVV",
	"VVVVVVVVVVVVVVVVVVVV",
	"VVVVVVVVVVVVVVVVVVVV",
	"VVVVVVVVVVVVVVVVVVVV",
	".VVVVVVVVVVVVVVVVVV.",
	"..VVVVVVVVVVVVVVVV..",
	"....VVVVVVVVVVV.....",
];
/** Himself, as he sees himself in a dream. */
const SMALL = [
	["HH.HH", "PHHHP", "HHHHH", "LLLLL", "H...H"],
	["HH.HH", "PHHHP", "HHHHH", "HLLLH", ".H.H."],
];
/** What the dream is about, inside a cloud whose top left corner is (28, -14). */
const DREAMS: Record<DreamWay, (at: number, stage: Stage) => Array<Layer>> = {
	// He sits on it, and off they go.
	ride: (at, { token }) => {
		const bob = Math.floor(at / 4) % 2;
		return [
			...stamp(token, 35, -10 + bob),
			...stamp(SMALL[bob] ?? [], 36, -15 + bob),
			dots(
				"U",
				[0, 1, 2].map((index): Pixel => [46 - ((at + index * 5) % 16), -4 - index * 3]),
			),
		];
	},
	// Round and round.
	chase: (at, { token }) => {
		const x = 30 + Math.round(6 + 6 * Math.sin(at * 0.18));
		return [...stamp(token, 31 + Math.round(4 + 4 * Math.sin(at * 0.18 + 1.3)), -12), ...stamp(SMALL[at % 2] ?? [], x, -9 + (at % 4 < 2 ? 0 : 1))];
	},
	// They fall from the sky, all for him.
	rain: (at, { token }) => [
		...[0, 1].flatMap((index) => stamp(token, 30 + index * 9, -16 + Math.floor(((at + index * 9) % 18) / 3))),
		...stamp(SMALL[Math.floor(at / 3) % 2] ?? [], 36, -9),
	],
	// Bite by bite.
	eat: (at, { token }) => {
		const eaten = Math.min(7, Math.floor(at / 9));
		return [
			...stamp(
				token.map((row) => ".".repeat(eaten) + row.slice(eaten)),
				37,
				-11,
			),
			...stamp(SMALL[at % 4 < 2 ? 0 : 1] ?? [], 31 + Math.floor(eaten / 2), -9),
		];
	},
};

export const asleep: Scene = {
	solo: true,
	rest: ({ frame }) => sleep(frame),
	acts: [
		{
			// A dream about the palette.
			length: 112,
			play: (at, stage) => {
				if (at < 12) return sleep(stage.frame, false);
				const open = at >= 18 && at < 106;
				return {
					...sleep(stage.frame, false),
					mouth: at > 40 && at < 100 ? (at % 20 < 10 ? "smirk" : "smile") : "smile",
					props: [
						...stamp([".VV.", "VVVV", ".VV."], 25, -1),
						...stamp(["VV", "VV"], 23, 3),
						...(open ? stamp(CLOUD, 28, -16) : stamp([".VVV.", "VVVVV", ".VVV."], 32, -8)),
						...(open ? DREAMS[stage.cast.dream](at - 18, stage) : []),
					],
				};
			},
		},
		{ length: 40, play: () => ({}) },
		{
			// The bubble pops. What? Nothing. Back to sleep.
			length: 56,
			play: (at, { frame }) => {
				if (at < 8) return { ...sleep(frame, false), sink: 0, held: stamp(SNORE[3] ?? [], 16, 8) };
				const pop =
					at < 11
						? [
								dots("A", [
									[15, 6],
									[19, 5],
									[23, 7],
									[24, 11],
									[22, 15],
									[16, 15],
								]),
							]
						: [];
				if (at < 14) return { worn: NIGHTCAP, props: [], eyes: "wide", mouth: "open", lift: at < 10 ? 2 : 0, held: pop, busy: true };
				if (at < 36)
					return { worn: NIGHTCAP, props: [], held: [], eyes: at % 12 > 9 ? "closed" : "half", look: at < 24 ? [-1, 1] : [1, 1], mouth: "flat", busy: true };
				return { ...sleep(frame, false), eyes: at < 42 ? "half" : "closed", props: [] };
			},
		},
		{
			// He rolls over and talks in his sleep.
			length: 64,
			play: (at, { frame, cast }) => ({
				...sleep(frame, false),
				sway: at < 20 ? -1 : at < 44 ? 1 : 0,
				mouth: at % 8 < 4 && at > 10 && at < 50 ? "open" : "flat",
				props:
					at > 10 && at < 54
						? [
								...stamp(
									["VVVVVVVVVVVVVV", ...Array.from({ length: 9 }, () => "VVVVVVVVVVVVVV"), "VVVVVVVVVVVVVV", ".VV...........", "V............."],
									28,
									-9,
								),
								...floating(cast.haul.art.slice(0, 10), [35, -4]),
							]
						: [],
			}),
		},
		{
			// The sun has found him. Down with the cap.
			length: 88,
			when: "day",
			play: (at, { frame }) => {
				const down = at < 30 ? 0 : at < 76 ? 5 : 0;
				return {
					...sleep(frame, false),
					behind: sun(at, 88),
					eyes: at >= 14 && at < 30 ? "squeezed" : "closed",
					mouth: at >= 14 && at < 30 ? "wavy" : at < 76 ? "smile" : "flat",
					sway: at >= 18 && at < 30 ? 1 : 0,
					worn:
						down > 0
							? [
									...NIGHTCAP,
									...stamp(["VVVVVVVVVVVVVVVVVVVV", "CCCCCCCCCCCCCCCCCCCC", "CCCCCCCCCCCCCCCCCCCC", "CCCCCCCCCCCCCCCCCCCC", "VVVVVVVVVVVVVVVVVVVV"], 3, 1),
								]
							: NIGHTCAP,
					props: at > 40 ? snores(frame) : [],
				};
			},
		},
		{
			// A star goes by and leaves something on his cap.
			length: 96,
			when: "night",
			play: (at, { frame }) => {
				const age = at - 24;
				const here = between([-20, -16], [14, -5], Math.max(0, age) / 14);
				const landed = age >= 14;
				return {
					...sleep(frame, false),
					sink: landed && age < 16 ? 2 : breathe(frame, 32),
					behind: stars(at, Math.min(6, Math.floor(at / 4), Math.floor((96 - at) / 3))),
					worn:
						landed && at < 90
							? [...NIGHTCAP, ...stamp(at % 10 < 5 ? ["..Y..", ".YYY.", "YYEYY", ".YYY.", ".Y.Y."] : ["..Y..", "..Y..", "YYEYY", ".YYY.", "Y...Y"], 11, -6)]
							: NIGHTCAP,
					mouth: landed ? "smirk" : "flat",
					props: age >= 0 && !landed ? stamp(["N.....", ".NN...", "..NNY.", "...YEY", "....Y."], here[0], here[1]) : at > 50 ? snores(frame) : [],
				};
			},
		},
	],
};
