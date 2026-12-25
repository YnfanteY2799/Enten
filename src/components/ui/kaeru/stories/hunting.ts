import {
	AHEAD,
	between,
	breathe,
	burst,
	floating,
	glints,
	hopAt,
	notes,
	picture,
	rays,
	rock,
	stars,
	toward,
	wisps,
	type Scene,
	type SceneFrame,
	type Stage,
} from "../acting.ts";
import { line, stamp, type Layer, type Pixel } from "../sprites.ts";

import type { PreyWay, Taste } from "../casts.ts";

/** The palette's prey. After dark it carries a light. */
export const prey = (at: Pixel, { frame, night, cast }: Stage, pace = 2): Array<Layer> => [
	...floating(picture(cast.prey.art, frame, pace), at),
	...(night ? glints(at, frame, 5) : []),
];

const MOUTH: Pixel = [13, 10];
const SPOT: Pixel = [36, 10];

/** Where it is after `at` of 56 frames on its way to where he can reach it. */
function path(way: PreyWay, at: number): Pixel {
	const t = at / 56;
	switch (way) {
		case "dart": {
			// Still, then somewhere else at once.
			const stops: ReadonlyArray<Pixel> = [[-20, 2], [-10, 12], [-4, -5], [12, -8], [26, -4], [40, 2], SPOT];
			const leg = Math.min(5, Math.floor(at / 9));
			return between(stops[leg] ?? SPOT, stops[leg + 1] ?? SPOT, Math.min(1, (at - leg * 9) / 3));
		}
		case "fall":
			return [Math.round(22 + 14 * t + 7 * Math.sin(at * 0.22) * (1 - t)), Math.round(-14 + 24 * t)];
		case "rise":
			return [Math.round(-9 + 45 * t ** 2), Math.round(20 - 26 * Math.sin(t * Math.PI * 0.72) + 7 * t ** 4)];
		default:
			return [Math.round(-14 + 50 * t), Math.round(-4 + 5 * Math.sin(at * 0.45) * (1 - t) + 14 * t ** 3)];
	}
}

const BUBBLE = [".AAAA.", "AEE..A", "AE...A", "A....A", "A....A", ".AAAA."];
/** What it was, once he has swallowed it. About 50 frames. */
const TASTES: Record<Taste, (at: number, stage: Stage) => Partial<SceneFrame>> = {
	savour: (at) => (at < 34 ? { ...rock(at, 5), eyes: "happy", mouth: at % 8 < 4 ? "flat" : "smirk" } : { eyes: "calm", mouth: at < 42 ? "blep" : "smile" }),
	// It is still singing in there.
	sing: (at) => ({
		...rock(at, 3),
		puffed: at % 8 < 4,
		eyes: at < 8 ? "wide" : "closed",
		mouth: at % 8 < 4 ? "smile" : "open",
		props: [...notes([28, 6], at, 1), ...notes([-3, 8], at + 5)],
	}),
	hot: (at) => {
		if (at < 8) return { eyes: "open", mouth: at % 4 < 2 ? "flat" : "smile" };
		if (at < 36)
			return {
				...hopAt(at % 9),
				eyes: at % 6 < 3 ? "wide" : "squeezed",
				mouth: "yawn",
				props: [
					...stamp(
						at % 4 < 2 ? ["..H.H..", ".HSHSH.", "HSYYYSH", ".HYYYH."] : [".H..H..", ".SHSSH.", "HSYYYSH", ".SYYYS."],
						24 + (at % 3),
						6 - (at % 9 > 0 && at % 9 < 6 ? 5 : 0),
					),
					...wisps([9, -2], at, 3),
					...wisps([17, -2], at + 7, 3),
				],
			};
		return { eyes: "half", mouth: "blep", sink: 1, props: wisps([13, -1], at, 2) };
	},
	zap: (at, { frame }) =>
		at < 6
			? { eyes: "calm", mouth: "smirk" }
			: at < 30
				? {
						sway: frame % 2 ? 1 : -1,
						lift: frame % 4 < 2 ? 1 : 0,
						pose: "hop",
						eyes: "wide",
						mouth: "grit",
						props: [0, 1, 2, 3].flatMap((index) =>
							stamp(frame % 2 ? ["Y..", ".YY", "Y.."] : ["..Y", "YY.", "..Y"], [-5, 27, -3, 26][index] ?? 0, ([0, 3, 11, 13][index] ?? 0) + (frame % 3)),
						),
					}
				: { eyes: at < 40 ? "crossed" : "half", mouth: "wavy", sink: 1, props: wisps([13, 0], at, 4) },
	// Down it went, and up it comes.
	burp: (at) => {
		if (at < 20) return { puffed: at > 6, eyes: at > 6 ? "wide" : "open", mouth: "flat", sink: at % 4 < 2 ? 1 : 0 };
		const age = at - 20;
		return {
			eyes: age < 6 ? "squeezed" : "open",
			look: age < 26 ? [1, age > 10 ? -1 : 1] : AHEAD,
			mouth: age < 6 ? "open" : age < 24 ? "smile" : "laugh",
			props: age < 24 ? stamp(BUBBLE, Math.round(16 + age * 0.9 + Math.sin(age * 0.5)), 6 - age) : age < 26 ? rays([40, -14], 3, 6, "A", 6) : [],
		};
	},
	sneeze: (at) =>
		at < 22
			? { eyes: at % 8 < 4 ? "half" : "closed", mouth: at % 8 < 4 ? "flat" : "yawn", sink: at % 8 < 4 ? 1 : 0 }
			: at < 26
				? {
						eyes: "squeezed",
						mouth: "open",
						sink: 2,
						sway: at % 2 ? 1 : -1,
						props: [...burst("K", [13, 11], at - 21, 5, 8), ...burst("V", [13, 13], at - 21, 9, 6)],
					}
				: { eyes: at < 36 ? "wide" : "calm", mouth: at < 36 ? "flat" : "smile", props: burst("K", [13, 11], at - 21, 5, 8) },
	// All that glitters was in fact gold.
	gleam: (at) => ({
		eyes: at < 10 ? "wide" : "happy",
		mouth: at < 10 ? "open" : "grit",
		props: [...glints([13, 7], at, 15, "S"), ...(at > 10 && at < 30 ? rays([13, 8], 17, 19 + (at % 4), "Y") : [])],
	}),
	// Bitter. Out with it.
	spit: (at, stage) => {
		if (at < 16) return { eyes: at < 6 ? "open" : "squeezed", mouth: at < 6 ? "flat" : "wavy", sink: at % 4 < 2 ? 1 : 0 };
		const age = at - 16;
		return {
			eyes: age < 4 ? "squeezed" : "half",
			mouth: age < 24 ? "blep" : "flat",
			look: age < 20 ? [1, -1] : AHEAD,
			sway: age < 3 ? 1 : 0,
			props: age < 22 ? prey([18 + age * 1.6, Math.round(9 - age * 0.9 + 2 * Math.sin(age))], stage) : [],
		};
	},
	// Lighter than air.
	float: (at) => {
		const lift = at < 6 ? 0 : at < 40 ? Math.min(12, Math.floor((at - 6) / 2)) + (at > 28 && at % 8 < 4 ? 1 : 0) : Math.max(0, 12 - (at - 40) * 4);
		return {
			lift,
			pose: lift > 0 ? "hop" : "sit",
			puffed: at < 40,
			look: at < 26 ? [0, 1] : [0, -1],
			eyes: at < 26 || at >= 40 ? "wide" : "happy",
			mouth: at >= 40 ? "open" : "smile",
			sway: lift > 6 ? (rock(at, 6).sway ?? 0) : 0,
			sink: at === 43 || at === 44 ? 2 : 0,
		};
	},
	// Too much of a good thing.
	fast: (at) =>
		at < 6
			? { eyes: "open", mouth: "flat" }
			: at < 38
				? {
						...hopAt(at % 4 === 0 ? 0 : 1),
						sway: at % 2 ? 1 : -1,
						eyes: "wide",
						mouth: "grit",
						behind: [2, 8, 14].map((y, index) => line("N", [-9 - ((at + index * 2) % 4), y], [-4 - ((at + index * 2) % 4), y])),
						props: [2, 8, 14].map((y, index) => line("N", [30 + ((at + index * 2) % 4), y], [35 + ((at + index * 2) % 4), y])),
					}
				: { pose: "flop", eyes: "crossed", mouth: "blep", sink: 0 },
	// It stung him.
	puff: (at) => ({
		puffed: at > 4 && at < 44,
		eyes: at < 10 ? "wide" : at % 16 < 3 ? "closed" : "half",
		mouth: at < 10 ? "open" : "sad",
		sink: at < 10 ? 0 : breathe(at, 8),
		props: at > 4 && at < 12 ? rays([13, 10], 15, 18, "H", 7) : [],
	}),
	// It goes on shining in there.
	glow: (at) => ({
		eyes: at < 8 ? "wide" : "happy",
		mouth: "laugh",
		look: AHEAD,
		held: at % 8 < 5 ? stamp(["..YYYYYY..", ".YYEEEYYY.", ".YYEEEYYY.", ".YYYYYYYY.", "..YYYYYY.."], 8, 14) : [],
		props: at % 8 < 5 ? rays([13, 15], 16, 18, "Y", 9) : [],
	}),
};

export const hunting: Scene = {
	rest: () => ({}),
	acts: [
		{
			// It comes in, he gets it, and then there is the taste.
			length: 122,
			play: (at, stage) => {
				if (at < 56) {
					const here = path(stage.cast.prey.way, at);
					return {
						props: prey(here, stage),
						look: toward(here),
						eyes: at > 46 ? "fierce" : "open",
						mouth: at > 44 ? "flat" : "smile",
						sink: at > 46 ? 2 : breathe(at),
						busy: true,
					};
				}
				if (at < 61) {
					const reach = [0.5, 1, 1, 0.6, 0.2][at - 56] ?? 0;
					const tip = between(MOUTH, SPOT, reach);
					return {
						look: [1, 1],
						mouth: "open",
						sink: 0,
						sway: 1,
						props: [...prey(at < 58 ? SPOT : tip, stage), line("T", MOUTH, tip), line("T", [MOUTH[0], MOUTH[1] + 1], [tip[0], tip[1] + 1])],
						busy: true,
					};
				}
				if (at < 70) return { eyes: "squeezed", mouth: at % 4 < 2 ? "flat" : "smile", puffed: at > 65, sink: at % 4 < 2 ? 1 : 0, busy: true };
				return { look: AHEAD, sink: 0, ...TASTES[stage.cast.prey.taste](at - 70, stage), busy: true };
			},
		},
		{
			// It sits down on his nose.
			length: 84,
			play: (at, stage) => {
				const nose: Pixel = [13, 6];
				if (at < 22) {
					const here = between([-14, -8], nose, at / 22);
					return { props: prey([here[0], here[1] + Math.round(3 * Math.sin(at * 0.7))], stage), look: toward(here), busy: true };
				}
				if (at < 52)
					return {
						props: prey(nose, { ...stage, frame: Math.floor(stage.frame / 5) }),
						eyes: at < 34 ? "wide" : at % 8 < 6 ? "wide" : "closed",
						mouth: "flat",
						sink: 0,
						busy: true,
					};
				if (at < 58) return { props: prey(nose, stage), eyes: "squeezed", puffed: true, sink: at % 2 ? 1 : 0, busy: true };
				const age = at - 58;
				const here: Pixel = [13 + age * 2, 4 - age * 2];
				return {
					props: age < 14 ? prey(here, stage) : [],
					look: age < 16 ? toward(here) : AHEAD,
					mouth: age < 6 ? "open" : age < 14 ? "smile" : "blep",
					busy: true,
				};
			},
		},
		{
			// Two tries, and it is faster.
			length: 80,
			play: (at, stage) => {
				const here: Pixel = [Math.round(34 + 3 * Math.sin(at * 0.5)), Math.round(6 + 4 * Math.sin(at * 0.31))];
				const shot = at >= 20 && at < 24 ? at - 20 : at >= 40 && at < 44 ? at - 40 : -1;
				const dodge = shot >= 0 ? -7 : 0;
				if (at >= 58) {
					const age = at - 58;
					return {
						props: age < 12 ? prey([here[0] + age, here[1] - age * 2], stage) : [],
						look: age < 12 ? [1, -1] : AHEAD,
						mouth: age > 4 ? "blep" : "sad",
						eyes: age > 14 ? "half" : "open",
						busy: true,
					};
				}
				const tip = between([13, 10], [34, 8], [0.6, 1, 1, 0.5][shot] ?? 0);
				return {
					props: [...prey([here[0], here[1] + dodge], stage), ...(shot >= 0 ? [line("T", [13, 10], tip), line("T", [13, 11], [tip[0], tip[1] + 1])] : [])],
					look: [1, here[1] + dodge < 2 ? -1 : 1],
					mouth: shot >= 0 ? "open" : "flat",
					sway: shot >= 0 ? 1 : 0,
					busy: true,
				};
			},
		},
		{
			// Two of them. He tries to keep an eye on each.
			length: 80,
			when: "day",
			play: (at, stage) => {
				const angle = at * 0.2;
				const near = at < 56;
				const one: Pixel = [Math.round(13 + 22 * Math.cos(angle)), Math.round(4 + 8 * Math.sin(angle))];
				const two: Pixel = [Math.round(13 - 22 * Math.cos(angle)), Math.round(4 - 8 * Math.sin(angle * 1.3))];
				return {
					props: near ? [...prey(one, stage), ...prey(two, { ...stage, frame: stage.frame + 1 })] : [],
					look: near ? toward(one) : AHEAD,
					eyes: at < 34 ? "open" : near ? "wide" : "crossed",
					mouth: at < 34 ? "smile" : near ? "open" : "wavy",
					sway: at >= 34 ? (rock(at, 3).sway ?? 0) : 0,
					busy: true,
				};
			},
		},
		{
			// That one was not a fly.
			length: 96,
			when: "night",
			play: (at) => {
				const star: Pixel = [25, -11];
				const behind = stars(at, 5);
				if (at < 26)
					return {
						behind,
						props: [...stamp(["..Y..", ".YEY.", "..Y.."], star[0] - 2, star[1] - 1), ...glints(star, at, 4)],
						look: [1, -1],
						eyes: at > 16 ? "fierce" : "open",
						sink: at > 18 ? 2 : 0,
						busy: true,
					};
				if (at < 34) {
					const reach = [0.4, 0.8, 1, 1, 0.8, 0.5, 0.2, 0][at - 26] ?? 0;
					const tip = between(MOUTH, star, reach);
					return {
						behind,
						look: [1, -1],
						mouth: "open",
						props: [
							...stamp(["..Y..", ".YEY.", "..Y.."], (at < 29 ? star[0] : tip[0]) - 2, (at < 29 ? star[1] : tip[1]) - 1),
							line("T", MOUTH, tip),
							line("T", [MOUTH[0] + 1, MOUTH[1]], [tip[0] + 1, tip[1]]),
						],
						busy: true,
					};
				}
				return {
					behind,
					look: AHEAD,
					eyes: at < 44 ? "wide" : "happy",
					mouth: at < 44 ? "flat" : "grit",
					sink: at % 6 < 3 ? 1 : 0,
					props: [...rays([13, 8], 16, 17 + (at % 6), "Y", 10), ...glints([13, 6], at, 20)],
					busy: true,
				};
			},
		},
	],
};
