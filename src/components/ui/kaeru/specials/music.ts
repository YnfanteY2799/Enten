import { AHEAD, beam, flip, notes, rays, rise, rock, type Act } from "../acting.ts";
import { dots, line, stamp, type Pixel } from "../sprites.ts";

/** ジャズ: his solo. */
const SAX = ["OO........", ".SO.......", "..SS......", "..SSO.....", "..SYSO....", "...SSO....", "...SYSO.OO", "...SSSOOSS", "....SSSSYS", ".....SSSS."];
export const sax: Act = {
	length: 88,
	play: (at) => {
		if (at < 4 || at >= 84) return {};
		return {
			...rock(at, 4),
			pose: "hold",
			eyes: at % 40 > 32 ? "open" : "closed",
			look: [0, -1],
			mouth: "open",
			held: stamp(flip(SAX), 5, 10 - (at % 8 < 4 ? 1 : 0)),
			props: notes([-1, 11], at),
			busy: true,
		};
	},
};

/** ジャズ, after dark: the piano, both hands. */
export const piano: Act = {
	length: 92,
	play: (at) => {
		if (at < 4 || at >= 88) return {};
		const beat = Math.floor(at / 3);
		const down = (beat * 5) % 8;
		const last = at >= 76;
		return {
			pose: last && at < 80 ? "cheer" : "wave",
			mirror: beat % 2 === 0,
			beat: at % 3 === 0 ? 0 : 1,
			sway: beat % 4 < 2 ? -1 : 1,
			sink: beat % 2 ? 1 : 0,
			eyes: last ? "happy" : beat % 8 < 6 ? "closed" : "open",
			look: AHEAD,
			mouth: last ? "laugh" : beat % 8 < 4 ? "smile" : "open",
			held: [
				...stamp(
					[
						"KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK",
						"KVKVVKVKVVKVKVKVVKVKVVKVKVKVVKVK",
						"KVKVVKVKVVKVKVKVVKVKVVKVKVKVVKVK",
						"KVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVK",
						"KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK",
						".KK..........................KK.",
					],
					-3,
					15,
				),
				...stamp(["CC", "CC"], 1 + down * 3, 17),
			],
			props: [...notes([-3, 10], at), ...notes([29, 9], at + 7, 1)],
			busy: true,
		};
	},
};

/** 夜ジャズ: an old gramophone, and nobody is watching. */
export const gramophone: Act = {
	length: 96,
	play: (at) => {
		const playing = at >= 14 && at < 88;
		const pulse = playing && at % 6 < 3 ? 1 : 0;
		return {
			...(playing ? rock(at, 3) : { look: [-1, 1] }),
			...(at >= 4 && at < 14 ? { pose: "wave", mirror: true, beat: at % 4 < 2 ? 0 : 1 } : {}),
			...(playing && at % 24 >= 18 ? { pose: "cheer", beat: at % 4 < 2 ? 0 : 1 } : {}),
			eyes: playing ? (at % 48 < 30 ? "closed" : "happy") : "open",
			mouth: playing ? "smile" : "flat",
			props: [
				...stamp(
					["SS..........", "SYSS........", "SYYSSS......", "SYYYSSSS....", "SYYSSSS.S...", "SYSS....S...", "SS......S...", "........S..."],
					-20 - pulse,
					3,
				),
				...stamp(["..KKKKKKKKK.", "WWWWWWWWWWWW", "WDSWWDDWWSDW", "WWWWWWWWWWWW", "DDDDDDDDDDDD"], -16, 11).map((layer) => layer),
				...stamp(["WWWWWWWWWWWWWW", "DDDDDDDDDDDDDD", ".DD........DD.", ".DD........DD.", ".DD........DD."], -17, 16),
				...(playing ? notes([-18, 2], at, -1) : []),
			],
			busy: true,
		};
	},
};

/** 夜ジャズ, after dark: the double bass is taller than he is. */
export const doubleBass: Act = {
	length: 96,
	play: (at) => {
		if (at < 4 || at >= 92) return {};
		const plucked = at % 6 < 2;
		return {
			...rock(at, 6),
			pose: "wave",
			mirror: true,
			beat: plucked ? 1 : 0,
			look: [-1, 1],
			eyes: at % 36 < 24 ? "closed" : "half",
			mouth: at % 24 < 12 ? "smirk" : "smile",
			props: [
				...stamp(["DDDDD.", ".DDDDD", ...Array.from({ length: 9 }, () => ".KKKK.")], -11, -13),
				...stamp(
					[
						"...WWWWWW...",
						"..WWWWWWWW..",
						".WWWWWWWWWW.",
						".WWWWWWWWWW.",
						"..WWWWWWWW..",
						"..WWWWWWWW..",
						".WWWWWWWWWW.",
						"WWKWWWWWWKWW",
						"WWKWWWWWWKWW",
						"WWWKWWWWKWWW",
						"WWWWWWWWWWWW",
						"WWWWWWWWWWWW",
						".WWWWWWWWWW.",
						"..DDDDDDDD..",
					],
					-14,
					-2,
				),
				line("D", [-8, 12], [-8, 20]),
				...stamp(["KKKK"], -10, 8),
				line("V", [-9 + (plucked && at % 2 ? 1 : 0), -11], [-9, 7]),
				line("V", [-8 + (plucked && at % 2 ? -1 : 0), -11], [-8, 7]),
				...(plucked ? [line("N", [-17, 1], [-17, 4]), line("N", [0, 1], [0, 4])] : []),
				...notes([-18, 0], at),
			],
			busy: true,
		};
	},
};

/** Headphones on, eyes shut, all of him in it. */
export const groove: Act = {
	length: 72,
	play: (at) => (at >= 68 ? {} : { ...rock(at, 3), eyes: "happy", mouth: at % 24 < 12 ? "smile" : "laugh", props: notes([-3, 10], at), busy: true }),
};

/** 東京ジャズ, after dark: karaoke. He knows all the words. */
export const karaoke: Act = {
	length: 96,
	play: (at) => {
		if (at < 4) return { eyes: "closed" };
		const big = at >= 64 && at < 84;
		const left = 3 + Math.round(4 * Math.sin(at * 0.16));
		return {
			...(big ? { sink: 0, sway: 0 } : rock(at, 4)),
			pose: big ? "cheer" : "wave",
			mirror: true,
			beat: at % 8 < 4 ? 0 : 1,
			eyes: at >= 88 ? "wink" : big || at % 16 < 10 ? "closed" : "open",
			look: AHEAD,
			mouth: at >= 88 ? "smirk" : big ? "yawn" : at % 8 < 4 ? "laugh" : "open",
			behind: [beam(left, [-13, 2], [20, 9], "C"), beam(26 - left, [-13, 2], [20, 9], at % 16 < 8 ? "S" : "H")],
			held: at < 92 ? [...stamp(["UUU", "UKU", "UUU", ".K.", ".K.", ".K."], 20, 9), ...stamp(["FFFF", "HHHF", ".HHH"], 21, 13)] : [],
			props: [...notes([-4, 6], at), ...(big ? [line("N", [27, 3], [31, 1]), line("N", [28, 7], [33, 7]), line("N", [27, 11], [31, 13])] : [])],
			busy: true,
		};
	},
};

/** 東京夜ジャズ: drums. It was quiet before. */
export const drums: Act = {
	length: 92,
	play: (at) => {
		if (at < 4 || at >= 88) return {};
		const finale = at >= 68;
		const beat = Math.floor(at / 2);
		const crash = finale ? at % 4 < 2 : beat % 8 === 7;
		return {
			pose: "cheer",
			beat: finale ? ((at % 2) as 0 | 1) : ((beat % 2) as 0 | 1),
			sway: finale ? (at % 2 ? 1 : -1) : beat % 4 < 2 ? -1 : 1,
			sink: beat % 2 ? 1 : 0,
			eyes: finale ? "squeezed" : beat % 16 < 11 ? "closed" : "fierce",
			look: AHEAD,
			mouth: finale ? "grit" : beat % 8 < 5 ? "smile" : "laugh",
			held: [
				...stamp(["SSSSSSSSSS"], -11, crash ? 6 : 5),
				...stamp(["SSSSSSSSSS"], 27, crash ? 5 : 6),
				line("U", [-6, 6], [-6, 20]),
				line("U", [31, 6], [31, 20]),
				...stamp(["VVVVVVVV", "HHHHHHHH", "HSHHHHSH", "HHHHHHHH", "UUUUUUUU"], -5, 14 + (beat % 2)),
				...stamp(["VVVVVVVV", "HHHHHHHH", "HSHHHHSH", "HHHHHHHH", "UUUUUUUU"], 23, 14 + ((beat + 1) % 2)),
				...stamp(["..HHHHHHHH..", ".HVVVVVVVVH.", "HVVVVSSVVVVH", "HVVVSSSSVVVH", "HVVVVSSVVVVH", ".HVVVVVVVVH.", "..HHHHHHHH.."], 7, 14),
				line("W", [-3, 9], [-7, beat % 2 ? 12 : 6]),
				line("W", [28, 9], [32, beat % 2 ? 6 : 12]),
			],
			props: crash ? [...rays([-6, 5], 6, 8, "Y", 7), ...rays([32, 5], 6, 8, "Y", 7)] : [],
			busy: true,
		};
	},
};

/** 東京夜ジャズ, after dark: the trumpet, over the roofs. */
const SKYLINE = [
	"......K..............",
	"......K......KKKK....",
	"....KKKKK....KKKK....",
	"....KKKKK.KK.KKKK..KK",
	"KKK.KKKKKKKK.KKKKKKKK",
	"KKKKKKKKKKKKKKKKKKKKK",
	"KKKKKKKKKKKKKKKKKKKKK",
	"KKKKKKKKKKKKKKKKKKKKK",
	"KKKKKKKKKKKKKKKKKKKKK",
];
export const trumpet: Act = {
	length: 100,
	play: (at) => {
		if (at < 4 || at >= 96) return {};
		const up = rise(at - 4, 90, 9);
		const long = at >= 56 && at < 80;
		const windows = (
			[
				[-19, 6],
				[-14, 4],
				[-13, 7],
				[-9, 5],
				[-5, 3],
				[-4, 6],
				[-1, 7],
				[-16, 7],
				[-11, 7],
			] as const
		).filter((_, index) => (Math.floor(at / 9) + index * 3) % 5 > 1);
		return {
			pose: "hold",
			look: [-1, -1],
			sway: -1,
			sink: long ? 0 : at % 8 < 4 ? 1 : 0,
			eyes: long ? "squeezed" : at % 20 < 14 ? "closed" : "open",
			puffed: at % 8 < 5 || long,
			mouth: "flat",
			behind: [
				...stamp(SKYLINE, -21, 21 - up),
				dots(
					"Y",
					windows.map(([x, y]): Pixel => [x, y + 18 - up]).filter(([, y]) => y <= 20),
				),
			],
			held: [
				...stamp(
					["SS...............", "SYS.....K.K.K....", "SYYSSSSSSSSSSSSS.", "SYYSSSSSSSSSSSSSK", "SYS...S......S...", "SS....SSSSSSSS..."],
					-4,
					8 - (long ? 1 : 0),
				),
			],
			props: long
				? [line("Y", [-7, 6], [-13, 2]), line("Y", [-7, 9], [-15, 9]), line("Y", [-7, 12], [-13, 15]), ...notes([-9, 2], at - 56)]
				: notes([-8, 7], at),
			busy: true,
		};
	},
};
