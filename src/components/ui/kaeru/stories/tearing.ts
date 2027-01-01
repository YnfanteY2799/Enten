import { AHEAD, between, breathe, glints, hopAt, progress, rock, type Scene } from "../acting.ts";
import { stamp, type Layer, type Pixel } from "../sprites.ts";

const FRAME = [
	"...NN...NN...",
	"HHHHHHHHHHHHH",
	"HHHHHHHHHHHHH",
	"VVVVVVVVVVVVV",
	"VVVVVVVVVVVVV",
	"VVVVVVVVVVVVV",
	"VVVVVVVVVVVVV",
	"VVVVVVVVVVVVV",
	"UUUUUUUUUUUUU",
];
const LEGS = ["..W.......W..", ".WW.......WW.", ".W.........W.", "WW.........WW"];
const PAGE = ["VVVVVVV", "VNNVNNV", "VVVVVVV", "VNNVNNV", "VVVVVVV"];
const LEFT = 29;
const TOP = 8;

/** The day on the page, in three by three dots: another one after each page that goes. */
const DAYS = [
	["K.K.K", ".....", "K.H.K"],
	["K.K.K", ".....", "K.K.H"],
	["H.K.K", ".....", "K.K.K"],
	["K.H.K", ".....", "K.K.K"],
];

function calendar(day: number, marked = false): Array<Layer> {
	return [
		...stamp(LEGS, LEFT, TOP + 9),
		...stamp(FRAME, LEFT, TOP),
		...stamp(DAYS[day % DAYS.length] ?? [], LEFT + 4, TOP + 4),
		...(marked ? stamp(["HHH", "H.H", "HHH"], LEFT + 9, TOP + 3) : []),
	];
}

/** A page on its way down, from side to side like paper. */
function falling(at: number, from: Pixel): Array<Layer> {
	if (at < 0 || at > 26) return [];
	return stamp(PAGE, Math.round(from[0] - at * 1.3 + 4 * Math.sin(at * 0.5)), Math.min(16, Math.round(from[1] + at * 0.9 - 6 * Math.sin(at * 0.12))));
}

/** Kaeru and a calendar he tears the days off: nothing is on them. */
export const tearing: Scene = {
	rest: () => ({ props: calendar(0), look: [1, 1] }),
	acts: [
		{
			// One day, and the next, and the next.
			length: 96,
			play: (at) => {
				const turn = Math.floor(at / 30);
				const into = at % 30;
				const tearingNow = at < 90 && into < 8;
				return {
					pose: tearingNow ? "wave" : "sit",
					beat: into < 4 ? 0 : 1,
					look: into < 14 ? [1, 1] : [0, 1],
					eyes: tearingNow ? "fierce" : into < 20 ? "open" : "half",
					mouth: tearingNow ? "grit" : "flat",
					sway: tearingNow ? 1 : 0,
					props: [...calendar(turn + (into >= 6 ? 1 : 0)), ...(at < 90 ? falling(into - 6, [LEFT + 2, TOP]) : [])],
					busy: true,
				};
			},
		},
		{
			// That one, he circles.
			length: 72,
			play: (at) => ({
				pose: at < 24 ? "wave" : "sit",
				beat: at % 6 < 3 ? 0 : 1,
				look: at < 36 ? [1, 1] : AHEAD,
				eyes: at < 24 ? "open" : "happy",
				mouth: at < 24 ? "blep" : "laugh",
				...(at > 36 && at < 44 ? { lift: hopAt(at - 37).lift ?? 0 } : {}),
				props: [...calendar(3, at > 16), ...(at > 24 && at < 48 ? glints([LEFT + 10, TOP + 4], at, 6) : [])],
				busy: true,
			}),
		},
		{
			// A hat of yesterday.
			length: 80,
			when: "day",
			play: (at) => {
				const on = at >= 20 && at < 70;
				const way = progress(at, 8, 20);
				const hat = ["......V......", "....VVNVV....", "..VVNNVNNVV..", "VVVVVVVVVVVVV"];
				return {
					look: on ? AHEAD : [0, -1],
					eyes: on ? "happy" : "open",
					mouth: on ? "smirk" : "open",
					...(on ? rock(at, 5) : {}),
					worn: on ? stamp(hat, 7, -4) : [],
					props: [...calendar(1), ...(way > 0 && way < 1 ? stamp(hat, ...(between([LEFT, TOP - 4], [7, -4], way) as [number, number])) : [])],
					busy: true,
				};
			},
		},
		{
			// It is late. Tomorrow is another page.
			length: 70,
			when: "night",
			play: (at) => ({
				eyes: at < 12 ? "half" : "closed",
				mouth: at < 12 ? "yawn" : at % 24 < 12 ? "flat" : "open",
				sink: at < 12 ? 0 : breathe(at, 24) ? 2 : 1,
				props: calendar(2),
				busy: true,
			}),
		},
	],
};
