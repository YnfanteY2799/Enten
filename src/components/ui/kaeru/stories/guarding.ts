import { AHEAD, between, breathe, burst, picture, progress, rock, standing, stars, type Scene, type Stage } from "../acting.ts";
import { dots, line, stamp, type Layer, type Pixel } from "../sprites.ts";
import { prey } from "./hunting.ts";

import type { HatName } from "../casts.ts";

const HATS: Record<HatName, { rows: ReadonlyArray<string>; left: number; top: number }> = {
	kabuto: {
		rows: [
			"S................S",
			"SS..............SS",
			".SS............SS.",
			".SSS....SS....SSS.",
			"..SSSS.SSSS.SSSS..",
			"....CCCSSSSCCC....",
			"...CCCCCSSCCCCC...",
			"..CCCXCCCCCCXCCC..",
			"..XXXXXXXXXXXXXX..",
		],
		left: 4,
		top: -6,
	},
	kasa: {
		rows: [
			"..........CC..........",
			".......CCCXCCCC.......",
			"....CCCXCCCXCCCXCC....",
			".CCXCCCCXCCCCXCCCCXCC.",
			"XXXXXXXXXXXXXXXXXXXXXX",
			".......XXXXXXXX.......",
		],
		left: 2,
		top: -4,
	},
	wizard: {
		rows: [
			"............CC....",
			"..........CCCC....",
			".........CCCC.....",
			"........CCSCC.....",
			".......CCCCCC.....",
			"......CCCCCSCC....",
			".....SSSSSSSSS....",
			"CCCCCCCCCCCCCCCCCC",
			".XXXXXXXXXXXXXXXX.",
		],
		left: 4,
		top: -7,
	},
	biker: { rows: ["....CCCCEECCCC....", "..CCCCCCEECCCCCC..", ".CCCCCCCEECCCCCCC.", "CCCCCCCCEECCCCCCCC", "XXXXXXXXXXXXXXXXXX"], left: 4, top: -4 },
	hardhat: { rows: ["......SSSSSS......", "....SSSSYYSSSS....", "...SSSSSYYSSSSS...", "..SSSSSSYYSSSSSS..", "SSSSSSSSSSSSSSSSSS"], left: 4, top: -4 },
	bouncer: { rows: ["....KKKKKKKKKK....", "...KKKKKKKKKKKK...", "...KKKKKKKKKKKK...", "...CCCCCCCCCCCC...", "KKKKKKKKKKKKKKKKKK"], left: 4, top: -4 },
};
const helmet = ({ cast }: Stage, slip = 0): Array<Layer> => {
	const { rows, left, top } = HATS[cast.guard.hat];
	return stamp(rows, left, top + slip);
};

/** The pole at his side. It stands in the ground, or `up` rows off it. */
const POLE_X = 33;
const TIP = -2;
function pole({ cast, night, frame }: Stage, up = 0): Array<Layer> {
	const { tip, shaft, lit } = cast.guard;
	return [
		line(shaft, [POLE_X - 1, TIP - up], [POLE_X - 1, 20 - up]),
		line(shaft === "W" ? "D" : shaft, [POLE_X, TIP - up], [POLE_X, 20 - up]),
		...standing(tip, POLE_X, TIP - up),
		// Its own light, or a small lamp for the night watch.
		...(lit && frame % 8 < 5
			? [
					dots("Y", [
						[POLE_X - 7, TIP - 4 - up],
						[POLE_X + 6, TIP - 4 - up],
						[POLE_X - 6, TIP - 9 - up],
						[POLE_X + 5, TIP - 9 - up],
					]),
				]
			: []),
		...(night && !lit
			? [
					line("K", [POLE_X + 1, 4 - up], [POLE_X + 4, 4 - up]),
					...stamp(["KKK", "YYY", "YEY", "YYY", "KKK"], POLE_X + 3, 5 - up),
					...(frame % 8 < 5
						? [
								dots("Y", [
									[POLE_X + 1, 7 - up],
									[POLE_X + 7, 7 - up],
									[POLE_X + 4, 11 - up],
								]),
							]
						: []),
				]
			: []),
	];
}

const GHOST = [
	["..EEEEE..", ".EEEEEEE.", "EEPEEEPEE", "EEEEEEEEE", "EEEPPPEEE", "EEEEEEEEE", "EEEEEEEEE", "E.EE.EE.E"],
	["..EEEEE..", ".EEEEEEE.", "EEPEEEPEE", "EEEEEEEEE", "EEEPPPEEE", "EEEEEEEEE", "EEEEEEEEE", ".EE.EE.EE"],
];

export const guarding: Scene = {
	rest: (stage) => ({ worn: helmet(stage), slung: [], behind: pole(stage), mouth: "flat", sink: breathe(stage.frame, 24) }),
	acts: [
		{
			// Left, right, and nothing gets past. A thump on the ground to finish.
			length: 80,
			play: (at, stage) => {
				const side = ([-1, 0, 1, 0] as const)[Math.floor(at / 14) % 4] ?? 0;
				const thump = at >= 60 && at < 72;
				const up = thump ? ([3, 5, 5, 0, 0, 0, 3, 5, 5, 0, 0, 0][at - 60] ?? 0) : 0;
				const landed = at === 63 || at === 64 || at === 69 || at === 70;
				return {
					look: thump ? AHEAD : [side, 1],
					sway: thump ? 0 : side,
					eyes: at % 28 === 26 ? "closed" : at > 58 ? "fierce" : "open",
					mouth: thump ? "grit" : "flat",
					sink: landed ? 1 : 0,
					behind: pole(stage, up),
					worn: helmet(stage),
					props: landed
						? [
								dots("N", [
									[POLE_X - 4, 19],
									[POLE_X + 4, 19],
									[POLE_X - 6, 18],
									[POLE_X + 6, 18],
								]),
							]
						: [],
					busy: true,
				};
			},
		},
		{
			// The hat is somebody else's.
			length: 80,
			play: (at, stage) => {
				const slip = at < 12 ? 0 : at < 24 ? Math.min(6, Math.floor((at - 12) / 2) + 1) : at < 52 ? 6 : Math.max(0, 6 - (at - 52) * 2);
				return {
					worn: helmet(stage, slip),
					look: slip > 0 ? [0, -1] : AHEAD,
					mouth: slip > 0 ? (at > 34 ? "sad" : "open") : at > 60 ? "smirk" : "flat",
					sway: at >= 30 && at < 50 ? rock(at, 2).sway : 0,
					sink: at >= 52 && at < 55 ? 2 : 0,
					busy: true,
				};
			},
		},
		{
			// Something small sits down on the pole. He looks around before he smiles.
			length: 88,
			play: (at, stage) => {
				const seat: Pixel = [POLE_X, TIP - stage.cast.guard.tip.length - 2];
				const here = at < 20 ? between([54, -20], seat, at / 20) : at < 72 ? seat : between(seat, [56, -24], (at - 72) / 12);
				const resting = at >= 20 && at < 72;
				return {
					look: at < 34 ? [1, -1] : at < 42 ? [-1, 1] : at < 72 ? [1, -1] : AHEAD,
					eyes: at >= 48 && at < 68 ? "happy" : at < 34 ? "fierce" : "open",
					mouth: at >= 44 && at < 70 ? "laugh" : "flat",
					props: at < 84 ? prey(here, stage, resting ? 8 : 2) : [],
					busy: true,
				};
			},
		},
		{
			// Practice. It is heavier than it looks.
			length: 84,
			when: "day",
			play: (at, stage) => {
				const { tip, shaft } = stage.cast.guard;
				if (at < 48) {
					// Around and around over his head.
					const angle = at * 0.5;
					const end: Pixel = [Math.round(13 + 17 * Math.cos(angle)), Math.round(-6 + 5 * Math.sin(angle))];
					const other: Pixel = [Math.round(13 - 12 * Math.cos(angle)), Math.round(-6 - 4 * Math.sin(angle))];
					return {
						behind: [],
						props: [line(shaft, other, end), ...standing(tip, end[0], end[1] + 2)],
						pose: "cheer",
						beat: at % 4 < 2 ? 0 : 1,
						worn: helmet(stage),
						look: AHEAD,
						eyes: "fierce",
						mouth: at % 16 < 8 ? "grit" : "laugh",
						busy: true,
					};
				}
				const down = at < 74;
				return {
					behind: down ? [] : pole(stage),
					props: down ? [line(shaft, [-4, 20], [30, 20]), ...burst("N", [4, 19], at - 49, 5, 8), ...burst("N", [24, 19], at - 49, 8, 8)] : [],
					worn: helmet(stage, at < 58 ? 5 : 0),
					sink: at < 52 ? 2 : 0,
					look: at < 66 ? [1, 1] : AHEAD,
					eyes: at < 58 ? "crossed" : at < 74 ? "half" : "calm",
					mouth: at < 58 ? "wavy" : "flat",
					busy: true,
				};
			},
		},
		{
			// Nothing gets past him. Nothing at all.
			length: 104,
			when: "night",
			play: (at, stage) => {
				const up = progress(at, 10, 26);
				const away = progress(at, 84, 100);
				const x = at < 46 ? -8 : at < 60 ? -8 - (at - 46) * 2 : -30;
				const right = at >= 62;
				const here: Pixel = right ? [48 + Math.round(20 * away), Math.round(12 - 6 * progress(at, 62, 70) - 10 * away)] : [x, Math.round(20 - 14 * up)];
				const turned = at >= 48 && at < 60;
				const caught = at >= 72;
				return {
					behind: [...stars(at, 4), ...(at > 10 ? standing(picture(GHOST, at, 4), here[0], here[1] + 4) : []), ...pole(stage)],
					worn: helmet(stage, caught && at < 76 ? -3 : 0),
					look: at < 34 ? [1, 1] : turned ? [-1, 1] : caught ? [1, 1] : at < 48 ? AHEAD : [-1, 1],
					sway: turned ? -1 : 0,
					sink: at >= 76 && at < 96 ? 2 : breathe(at, 24),
					eyes: caught ? (at < 96 ? "wide" : "half") : at >= 34 && at < 48 ? "half" : "open",
					mouth: caught ? (at < 80 ? "open" : at < 96 ? "wavy" : "flat") : "flat",
					busy: true,
				};
			},
		},
	],
};
