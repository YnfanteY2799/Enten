import {
	AHEAD,
	beam,
	between,
	breathe,
	flip,
	floating,
	hopAt,
	onHead,
	picture,
	progress,
	rock,
	stars,
	toward,
	type Scene,
	type SceneFrame,
	type Stage,
} from "../acting.ts";
import { line, stamp, type Layer, type Pixel } from "../sprites.ts";

import type { FlyWay } from "../casts.ts";

const PLANE = ["VV..........", "VNVVV.......", ".VNVVVVV....", ".VVNNVVVVVV.", "..VVVNNNNNNN", "...UUVV.....", "....UU......"];

const flyer = ({ cast, frame }: Stage, at: Pixel, back = false): Array<Layer> => {
	const rows = picture(cast.flyer.art, frame, 3);
	return floating(back ? flip(rows) : rows, at);
};

/** How it goes by, and what he makes of it. 92 frames. */
const WAYS: Record<FlyWay, (at: number, stage: Stage) => Partial<SceneFrame>> = {
	// He jumps for it as it goes over, and misses.
	glide: (at, stage) => {
		const here: Pixel = [Math.round(-26 + at * 1.15), Math.round(-3 + 5 * Math.cos(at * 0.11))];
		return {
			...hopAt(at - 34),
			look: at < 72 ? toward(here) : AHEAD,
			eyes: at > 26 && at < 34 ? "fierce" : "open",
			mouth: at >= 32 && at < 44 ? "open" : at >= 44 && at < 66 ? "flat" : "smile",
			props: at < 76 ? flyer(stage, here) : [],
		};
	},
	// He tries it too.
	flap: (at, stage) => {
		const here: Pixel = [Math.round(-26 + at * 1.1), Math.round(-6 + 3 * Math.sin(at * 0.5))];
		const trying = at >= 38 && at < 74;
		return {
			look: at < 74 ? toward(here) : AHEAD,
			...(trying ? { pose: "cheer", beat: at % 4 < 2 ? 0 : 1, lift: [0, 1, 2, 1][at % 4] ?? 0, sink: 0 } : {}),
			eyes: trying ? "fierce" : at >= 74 ? "half" : "open",
			mouth: trying ? "grit" : at >= 74 ? "wavy" : "smile",
			props: at < 80 ? flyer(stage, here) : [],
		};
	},
	// It takes its time, so he does too.
	float: (at, stage) => {
		const here: Pixel = [Math.round(-26 + at * 0.9), Math.round(-6 + 2 * Math.sin(at * 0.14))];
		return {
			look: toward(here),
			sway: here[0] < 6 ? -1 : here[0] > 20 ? 1 : 0,
			sink: breathe(at, 16),
			eyes: "open",
			...(at > 40 && at < 76 ? { pose: "wave", beat: at % 8 < 4 ? 0 : 1, mouth: "laugh" } : { mouth: at < 40 ? "open" : "smile" }),
			props: flyer(stage, here),
		};
	},
	// Blink, and you missed it. It comes back.
	zoom: (at, stage) => {
		const first = at - 14;
		const second = at - 46;
		const passing = first >= 0 && first < 12 ? first : second >= 0 && second < 12 ? second : -1;
		const back = second >= 0;
		const x = back ? 60 - passing * 8 : -34 + passing * 8;
		const y = back ? -3 : 2;
		const blown = (first >= 4 && first < 16) || (second >= 4 && second < 16);
		return {
			look: first < 0 ? [-1, 1] : at < 40 ? [1, 1] : back && second > 8 ? [-1, 1] : AHEAD,
			sway: blown ? (back ? -1 : 1) : 0,
			sink: blown ? 2 : 0,
			eyes: blown ? "squeezed" : at < 14 ? "open" : at < 66 ? "wide" : "crossed",
			mouth: blown ? "grit" : at < 14 ? "smile" : at < 66 ? "open" : "wavy",
			props:
				passing < 0
					? []
					: [...[0, 2, 4].map((row) => line("N", [back ? x + 10 : x - 24, y - 2 + row], [back ? x + 24 : x - 10, y - 2 + row])), ...flyer(stage, [x, y], back)],
		};
	},
	// Post for him.
	letter: (at, stage) => {
		const here: Pixel = [Math.round(-26 + at * 1.6), -8];
		const envelope = ["VVVVVVVV", "VNVVVVNV", "VVNTTNVV", "VVVTTVVV", "VVVVVVVV"];
		const fall = at - 24;
		if (fall >= 14) {
			const reading = at < 84;
			return {
				pose: reading ? "hold" : "sit",
				held: reading
					? stamp(at < 48 ? envelope : ["VVVVVVVVVV", "VNNNNNNNNV", "VVVVVVVVVV", "VNNNNNNVVV", "VVVVVVVVVV", "VNNNNVVTTV"], at < 48 ? 9 : 8, at < 48 ? 14 : 13)
					: [],
				look: at < 48 ? AHEAD : [Math.floor(at / 6) % 2 ? 1 : -1, 1],
				eyes: at < 72 ? "open" : "happy",
				mouth: at < 48 ? "open" : at < 72 ? "flat" : "laugh",
				props: here[0] < 60 ? flyer(stage, here) : [],
			};
		}
		return {
			look: fall < 0 ? toward(here) : [0, -1],
			eyes: "open",
			mouth: fall < 0 ? "smile" : "open",
			pose: fall > 4 ? "cheer" : "sit",
			beat: 1,
			props: [...flyer(stage, here), ...(fall >= 0 ? stamp(envelope, 9 + Math.round(2 * Math.sin(fall * 0.5)), -8 + fall) : [])],
		};
	},
	// Up it goes, and he with it, for a moment.
	rise: (at, stage) => {
		const here: Pixel = [Math.round(-10 + at * 0.35 + 2 * Math.sin(at * 0.2)), Math.round(16 - at * 0.45)];
		return {
			look: toward(here),
			eyes: at > 40 && at < 64 ? "wide" : "open",
			...(at >= 60 && at < 86 ? { pose: "wave", mirror: here[0] < 13, beat: at % 6 < 3 ? 0 : 1 } : {}),
			mouth: at > 30 ? "laugh" : "open",
			sink: at < 40 ? breathe(at) : 0,
			behind: flyer(stage, here),
		};
	},
};

export const planes: Scene = {
	rest: () => ({}),
	acts: [
		{ length: 92, play: (at, stage) => ({ ...WAYS[stage.cast.flyer.way](at, stage), busy: at < 80 }) },
		{
			// This one lands on him.
			length: 88,
			play: (at, stage) => {
				const rows = stage.cast.flyer.art[0] ?? [];
				const seat = 0 - Math.floor(rows.length / 2);
				const landed = at >= 24 && at < 76;
				const here = at < 24 ? between([-24, -14], [13, seat], at / 24) : between([13, seat], [54, -16], (at - 76) / 12);
				return {
					look: landed ? [0, -1] : toward(here),
					...(landed ? { worn: onHead(rows, at < 27 ? 1 : 0) } : { props: flyer(stage, here) }),
					eyes: landed && at > 40 && at < 58 ? "happy" : landed && at < 30 ? "wide" : "open",
					mouth: landed ? (at < 34 ? "flat" : "laugh") : "open",
					sink: landed && at < 27 ? 2 : 0,
					sway: landed && at > 40 ? rock(at, 4).sway : 0,
					busy: true,
				};
			},
		},
		{
			// His own. It comes back around.
			length: 92,
			play: (at) => {
				const age = at - 24;
				const angle = age * 0.12;
				const here: Pixel = [Math.round(26 + age * 0.9), Math.round(5 - 9 * Math.sin(angle))];
				if (at < 24)
					return {
						pose: "wave",
						beat: at % 8 < 4 ? 0 : 1,
						look: [1, -1],
						mouth: "flat",
						held: stamp(PLANE, 24, 2 + (at % 8 < 4 ? 0 : 1)),
						sink: at > 18 ? 2 : 0,
						busy: true,
					};
				if (age > 24 && age < 52) {
					const back: Pixel = [46 - (age - 24) * 2, Math.round(-12 + (age - 24) * 0.3)];
					return {
						look: toward(back),
						mouth: "laugh",
						props: stamp(
							PLANE.map((row) => [...row].reverse().join("")),
							back[0],
							back[1],
						),
						busy: true,
					};
				}
				return {
					pose: age < 6 ? "wave" : "sit",
					beat: 1,
					look: [1, -1],
					eyes: age >= 52 ? "happy" : "open",
					mouth: "laugh",
					props: age <= 24 ? stamp(PLANE, here[0], here[1]) : [],
					busy: true,
				};
			},
		},
		{
			// The biggest one so far, with a pilot.
			length: 88,
			when: "day",
			play: (at) => {
				const lift = Math.round(12 * Math.sin(progress(at, 12, 76) * Math.PI)) + (at > 24 && at < 64 && at % 8 < 4 ? 1 : 0);
				if (at < 12) return { sink: 2, eyes: "fierce", mouth: "grit", busy: true };
				return {
					lift: Math.max(0, lift),
					sink: 0,
					sway: at % 16 < 8 ? 1 : 0,
					look: [1, at < 44 ? -1 : 1],
					eyes: at < 60 ? "happy" : "wide",
					mouth: at < 60 ? "laugh" : "open",
					pose: "hop",
					held: stamp(
						[
							"VV..............................",
							"VNVV............................",
							".VNVVVVVVVVVVVVVVVVVVVVVVVVV....",
							"..VVNNNNNNNNNNNNNNNNNNNNNNVVVVVV",
							"...VVVVVVVVVVVVVVVVVVVVVNNNN....",
							".....UUUUUUUUUUUUUUUU...........",
						],
						-3,
						15,
					),
					behind: [-6, 2, 10].map((y, index): Layer => {
						const x = 48 - ((at * 4 + index * 23) % 84);
						return line("N", [x, y], [x + 6, y]);
					}),
					busy: true,
				};
			},
		},
		{
			// That was not a plane. It puts him back.
			length: 112,
			when: "night",
			play: (at) => {
				const x = at < 24 ? Math.round(-30 + (43 * at) / 24) : at < 92 ? 13 : 13 + (at - 92) * 4;
				const lift = at < 34 || at > 86 ? 0 : Math.min(9, Math.floor((at - 34) / 2), Math.floor((86 - at) / 2));
				const saucer = [
					"......CCCCCC......",
					"....CCEECCCCCC....",
					"..UUUUUUUUUUUUUU..",
					at % 6 < 3 ? "UUYUUUUHUUUUYUUUHU" : "UUHUUUUYUUUUHUUUYU",
					"...UUUUUUUUUUUU...",
				];
				const lit = at >= 28 && at < 90;
				return {
					lift: Math.max(0, lift),
					pose: lift > 0 ? "hop" : "sit",
					behind: [...stars(at, 5), ...(lit ? [beam(13, [-11, 5], [20, 17])] : [])],
					props: stamp(saucer, x - 9, -17 + (at % 12 < 6 ? 0 : 1)),
					look: at < 24 ? toward([x, -8]) : [0, -1],
					eyes: lit ? "wide" : at < 28 ? "open" : at < 102 ? "crossed" : "half",
					mouth: lit ? (at % 8 < 4 ? "open" : "wavy") : at < 28 ? "flat" : "wavy",
					sway: lift > 3 ? (rock(at, 4).sway ?? 0) : 0,
					busy: true,
				};
			},
		},
	],
};
