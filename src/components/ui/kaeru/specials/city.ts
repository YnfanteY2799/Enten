import { AHEAD, beam, breathe, burst, glints, hopAt, progress, type Act } from "../acting.ts";
import { dots, line, stamp, type Layer, type Pixel } from "../sprites.ts";

/** 東京: a rice ball from the corner shop. */
const ONIGIRI = [
	["....VV....", "...VVVV...", "..VVVVVV..", ".VVVKKVVV.", ".VVVKKVVV.", "..VVKKVV.."],
	["..........", ".....VV...", "..V.VVVV..", ".VVVKKVVV.", ".VVVKKVVV.", "..VVKKVV.."],
	["..........", "..........", "..........", ".V.VKKVV..", ".VVVKKVVV.", "..VVKKVV.."],
];
export const onigiri: Act = {
	length: 80,
	play: (at) => {
		if (at < 4 || at >= 76) return {};
		const bite = at < 20 ? 0 : at < 38 ? 1 : at < 56 ? 2 : 3;
		const chewing = bite > 0 && bite < 3 && (at - 20) % 18 > 3;
		return {
			pose: bite < 3 ? "hold" : "sit",
			eyes: bite === 3 ? "happy" : chewing ? "closed" : "open",
			look: AHEAD,
			mouth: bite === 3 ? "laugh" : chewing ? (at % 4 < 2 ? "flat" : "smile") : "open",
			held: stamp(ONIGIRI[bite] ?? [], 8, bite > 0 && !chewing ? 12 : 14),
			busy: true,
		};
	},
};

/** 東京, after dark: the machine on the corner is always open. */
export const vending: Act = {
	length: 104,
	play: (at) => {
		const pressing = at >= 12 && at < 22;
		const dropped = at >= 24;
		const drinking = at >= 44 && at < 74;
		const burp = at >= 82 && at < 90;
		const can = ["UUU", "HHH", "HEH", "HHH", "UUU"];
		return {
			...(pressing ? { pose: "wave", mirror: true, beat: at % 4 < 2 ? 0 : 1 } : at >= 36 && at < 76 ? { pose: "hold" } : {}),
			look: at < 36 ? [-1, 1] : AHEAD,
			eyes: at >= 24 && at < 30 ? "wide" : drinking ? "closed" : burp ? "squeezed" : at >= 74 ? "happy" : "open",
			puffed: at >= 76 && at < 82,
			mouth: pressing ? "flat" : drinking ? "smile" : burp ? "open" : "smile",
			sink: burp ? 2 : drinking ? (at % 6 < 3 ? 0 : 1) : breathe(at),
			held: at >= 36 && at < 76 ? stamp(can, 12, drinking ? 11 : 14) : [],
			props: [
				...stamp(
					[
						"CCCCCCCCCCCCCC",
						"CEEEEEEEEEEEEC",
						"CEHEGESEHECEEC",
						"CEHEGESEHECEEC",
						"CEEEEEEEEEEEEC",
						"CESEHECEGEHEEC",
						"CESEHECEGEHEEC",
						"CEEEEEEEEEEEEC",
						"CYCYCYCYCYCCUC",
						"CCCCCCCCCCCCUC",
						"CCCCCCCCCCCCCC",
						"CCCCCCCCCCCCCC",
						"CCKKKKKKKKKCCC",
						"CCKKKKKKKKKCCC",
						"CCKKKKKKKKKCCC",
						"CCCCCCCCCCCCCC",
						"XXXXXXXXXXXXXX",
					],
					-18,
					4,
				),
				...(dropped && at < 36 ? stamp(["UHHHU", "UHEHU", "UHHHU"], -14, 16) : []),
				...(at >= 22 && at < 25 ? [line("N", [-20, 15], [-21, 13]), line("N", [-3, 15], [-2, 13])] : []),
				...(burp
					? [
							dots("A", [
								[14, 4 - (at - 82)],
								[17, 3 - (at - 82)],
								[11, 2 - (at - 82)],
							]),
						]
					: []),
			],
			busy: true,
		};
	},
};

/** 東京ナイト: an umbrella. He is a frog, so he puts it down again. */
const CANOPY = [
	"..............CC..............",
	".........CCCCCCCCCCCC.........",
	".....CCCCCXCCCCCCCCXCCCCC.....",
	"...CCCCCCXCCCCCCCCCCXCCCCCC...",
	".CCCCCCCXCCCCCCCCCCCCXCCCCCCC.",
	"CC..CCCC...CCCCCCCC...CCCC..CC",
];
export const umbrella: Act = {
	length: 88,
	play: (at) => {
		if (at < 60) {
			const drops = [0, 5, 9, 14].map((late, index): Pixel => [[-2, 9, 19, 29][index] ?? 0, -9 + ((at + late) % 9)]);
			return {
				pose: "wave",
				mirror: true,
				beat: 1,
				look: at % 32 < 20 ? [0, -1] : AHEAD,
				mouth: "smile",
				sway: at % 24 < 12 ? 0 : -1,
				worn: [],
				behind: [line("W", [-2, -9], [-2, 13])],
				held: [...stamp(CANOPY, -3, -12), dots("A", drops)],
				busy: true,
			};
		}
		const wet = [-4, 2, 8, 14, 20, 26].map((column, index): Pixel => [column, -10 + ((at * 4 + index * 9) % 28)]);
		return {
			...hopAt((at - 62) % 12),
			eyes: "happy",
			mouth: "laugh",
			props:
				at < 84
					? [
							dots("A", wet),
							dots(
								"A",
								wet.map(([x, y]) => [x, y + 1]),
							),
						]
					: [],
			busy: true,
		};
	},
};

/** 東京ナイト, after dark: a neon sign of somebody he knows. */
const SIGN = ["..HHH...HHH..", ".H...H.H...H.", ".H.C.HHH.C.H.", "H...........H", "H..C.....C..H", "H...CCCCC...H", ".H.........H.", "..HHHHHHHHH.."];
export const neonSign: Act = {
	length: 100,
	play: (at) => {
		const lit = at >= 40 ? at % 34 !== 1 : at >= 14 && [14, 15, 19, 24, 25, 26, 30, 34, 35].includes(at);
		const kicked = at >= 36 && at < 40;
		const tube = SIGN.map((row) => (lit ? row : row.replace(/[HC]/g, "U")));
		return {
			look: at < 84 ? [-1, 1] : AHEAD,
			sway: kicked ? -1 : 0,
			sink: kicked ? 0 : breathe(at),
			...(at >= 60 && at < 84 ? { pose: "cheer", beat: at % 6 < 3 ? 0 : 1 } : {}),
			eyes: at < 30 ? "open" : at < 36 ? "half" : at < 40 ? "fierce" : at < 54 ? "wide" : "happy",
			mouth: at < 30 ? "flat" : at < 40 ? "grit" : at < 54 ? "open" : "laugh",
			behind: lit && at >= 40 ? [beam(-10, [9, 6], [20, 11], at % 16 < 8 ? "H" : "C")] : [],
			props: [
				line("K", [-10, 9], [-10, 20]),
				...stamp(
					Array.from({ length: 12 }, () => "K".repeat(17)),
					-18,
					-4,
				),
				...stamp(tube, -16, -2),
				...(kicked ? [...burst("Y", [-9, 16], at - 36, 3, 6)] : []),
				...(!lit && at > 14 && at < 36 && at % 5 === 0
					? [
							dots("Y", [
								[-3, -1],
								[-2, -3],
							]),
						]
					: []),
			],
			busy: true,
		};
	},
};

/** アキラ: something red goes by, very fast. */
const BIKE = [
	"......KKK......",
	".....KVVKK.....",
	"...HHHKKHHH....",
	".HHHHHHHHHHHHE.",
	"SHHHHHHHHHHHHHE",
	".KKK..HH..KKK..",
	"KKUKK....KKUKK.",
	"KKUKK....KKUKK.",
	".KKK......KKK..",
];
export const bike: Act = {
	length: 64,
	play: (at) => {
		const x = -34 + (at - 12) * 9;
		const passing = at >= 10 && at < 22;
		const gone = at - 16;
		const trail =
			at >= 12 && at < 30
				? [15, 17].map((y, index): Layer => line(index ? "S" : "H", [Math.min(44, Math.max(-18, -18 + (at - 20) * 7)), y - 1], [Math.min(44, x), y - 1]))
				: [];
		return {
			look: at < 14 ? [-1, 1] : at < 40 ? [1, 1] : AHEAD,
			eyes: gone >= 0 && gone < 5 ? "squeezed" : gone >= 5 && gone < 16 ? "wide" : at > 40 ? "happy" : "open",
			mouth: at > 40 ? "laugh" : gone >= 0 ? "open" : "flat",
			sway: gone >= 0 && gone < 6 ? 1 : 0,
			sink: gone >= 0 && gone < 6 ? 2 : breathe(at),
			behind: trail,
			props: passing && x < 44 ? stamp(BIKE, x, 12) : [],
			busy: at < 44,
		};
	},
};

/** アキラ, after dark: his turn. */
const RIDE = [
	"...........................HH...",
	".........................KKHHH..",
	"HHHHH...................KVVHHHH.",
	"HHHHHHHHHHHHHHHHHHHHHHHHHHHHHHHE",
	"SHHHHHHHHHHHHHHVVHHHHHHHHHHHHHHE",
	"..HHHHHHHHHHHHHVVHHHHHHHHHHH....",
];
export const ride: Act = {
	length: 96,
	play: (at) => {
		if (at < 6) return { look: AHEAD, eyes: "fierce", sink: 2, mouth: "smirk", busy: true };
		if (at >= 90) return hopAt(at - 90);
		const braking = at >= 70;
		const wheel =
			at % 4 < 2 || at > 84 ? [".KKKK.", "KKUUKK", "KUEEUK", "KUEEUK", "KKUUKK", ".KKKK."] : [".KKKK.", "KUKKUK", "KKEEKK", "KKEEKK", "KUKKUK", ".KKKK."];
		const jolt = !braking && at % 6 < 2 ? 1 : 0;
		const lines = braking
			? []
			: [-4, 4, 11].map((y, index): Layer => {
					const x = 46 - ((at * 7 + index * 29) % 74);
					return line("N", [x, y], [x + 8, y]);
				});
		return {
			pose: "sit",
			lift: 3 + jolt,
			look: [1, 1],
			sway: braking ? -1 : 1,
			sink: braking && at < 80 ? 2 : 1,
			eyes: braking ? (at < 82 ? "squeezed" : "open") : "fierce",
			mouth: braking ? (at < 82 ? "grit" : "smirk") : at % 24 < 16 ? "grit" : "laugh",
			behind: [...lines, ...(at < 84 ? [...[17, 18].map((y) => line(y === 17 ? "H" : "S", [Math.max(-34, -6 - (at - 6) * 4), y], [-3, y]))] : [])],
			held: stamp(RIDE, -3, 12),
			props: [
				...stamp(wheel, -2, 15),
				...stamp(wheel, 21, 15),
				...(braking && at < 84 ? [...burst("Y", [27, 20], at % 5, at, 7), ...burst("N", [30, 19], at % 7, at + 3, 5)] : []),
			],
			busy: true,
		};
	},
};

/** 夜アキラ: a wall, a can, and nobody around. */
const TAG = ["CC......CC", "CHC....CHC", "CHHCCCCHHC", "CHHHHHHHHC", "CHKHHHHKHC", "CHHHHHHHHC", "CHHKKKKHHC", ".CCCCCCCC."];
export const graffiti: Act = {
	length: 100,
	play: (at) => {
		const cells = Math.floor(progress(at, 12, 62) * 80);
		const done = at >= 64;
		const drawn = TAG.map((row, y) => [...row].map((cell, x) => (y * 10 + (y % 2 ? 9 - x : x) < cells ? cell : ".")).join(""));
		const y = Math.min(7, Math.floor(cells / 10));
		const x = y % 2 ? 9 - (cells % 10) : cells % 10;
		const spraying = at >= 12 && !done;
		return {
			...(at < 64 ? { pose: "wave", mirror: true, beat: at < 10 ? ((at % 2) as 0 | 1) : at % 6 < 3 ? 0 : 1 } : {}),
			look: at < 64 || (at >= 76 && at < 88) ? [-1, 1] : AHEAD,
			eyes: at < 64 ? "open" : at < 76 ? "happy" : at < 88 ? "wide" : "calm",
			mouth: at < 64 ? (at % 20 < 12 ? "flat" : "smirk") : at < 76 ? "laugh" : at < 88 ? "flat" : "smirk",
			held: at < 64 ? stamp([".K.", "CCC", "CEC", "CCC"], -4, 6) : [],
			props: [
				...stamp(drawn, -18, 4),
				...(spraying
					? [
							dots(at % 2 ? "C" : "H", [
								[-18 + x, 4 + y],
								[-17 + x + (at % 3), 3 + y],
								[-18 + x, 6 + y],
							]),
						]
					: []),
				...(done && at < 80 ? glints([-13, 8], at, 8, "E") : []),
				...(done
					? [line("C", [-15, 12], [-15, 12 + Math.min(4, Math.floor((at - 64) / 4))]), line("H", [-11, 12], [-11, 12 + Math.min(6, Math.floor((at - 64) / 5))])]
					: []),
			],
			busy: true,
		};
	},
};

/** 夜アキラ: a searchlight finds him. */
export const searchlight: Act = {
	length: 72,
	play: (at) => {
		const center = at < 24 ? -14 + at * 1.2 : at < 46 ? 13 : 13 + (at - 46) * 2;
		const beam: Array<Pixel> = [];
		if (center < 48)
			for (let y = -13; y <= 20; y += 1) {
				const half = 3 + (y + 13) * 0.36;
				for (let x = Math.ceil(center - half); x <= center + half; x += 1) if ((x + y) % 2 === 0) beam.push([x, y]);
			}
		const caught = at >= 18 && at < 46;
		return {
			look: caught ? AHEAD : [Math.sign(center - 13), -1],
			eyes: caught ? (at < 32 ? "wide" : at % 8 < 6 ? "wide" : "closed") : at > 56 ? "happy" : "open",
			mouth: caught ? "flat" : at > 56 ? "laugh" : "smile",
			sway: caught && at < 26 ? (at % 2 ? 1 : 0) : 0,
			sink: caught ? 1 : 0,
			behind: beam.length > 0 ? [dots("Y", beam)] : [],
			busy: at < 56,
		};
	},
};
