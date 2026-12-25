import { AHEAD, beam, burst, flip, glints, hopAt, notes, rays, rise, rock, standing, toward, type Scene, type SceneFrame, type Stage } from "../acting.ts";
import { dots, line, stamp, type Layer, type Pixel } from "../sprites.ts";

import type { GiftWay } from "../casts.ts";

const FLAPS = ["W............W", ".WW........WW."];
const CARTON = ["..DDDDDDDDDD..", ".WWWWWWWWWWWW.", ".WWWWWCCWWWWW.", ".WWWWWCCWWWWW.", ".WWWWWCCWWWWW.", ".WWWWWWWWWWWW.", ".WWWWWWWWWWWW.", ".DDDDDDDDDDDD."];
const BOX = [...FLAPS, ...CARTON];
const box = stamp(BOX, 29, 11);
/** The middle of its opening. */
const HOLE: Pixel = [36, 13];

/** What comes out, `up` rows above the edge. The rest of it is still inside. */
function emerging({ cast }: Stage, up: number, x = HOLE[0]): Array<Layer> {
	const { art } = cast.gift;
	const seen = Math.max(0, Math.min(art.length, Math.round(up)));
	return standing(art.slice(0, seen), x, HOLE[1] - 1 - Math.max(0, Math.round(up) - art.length));
}

/** How it comes out. About 72 frames, and at the end the box is empty again. */
const WAYS: Record<GiftWay, (at: number, stage: Stage) => Partial<SceneFrame>> = {
	// Somebody lives in there.
	peek: (at, stage) => {
		const up = at < 24 ? rise(at, 24, 3) : rise(at - 24, 46, stage.cast.gift.art.length);
		return {
			look: [1, 1],
			sway: at < 24 ? 1 : 0,
			eyes: at < 24 ? "open" : at < 34 ? "wide" : at < 62 ? "happy" : "open",
			mouth: at < 24 ? "flat" : at < 34 ? "open" : "laugh",
			...(at >= 38 && at < 62 ? { pose: "wave", beat: at % 6 < 3 ? 0 : 1 } : {}),
			props: [...emerging(stage, up), ...box],
		};
	},
	fly: (at, stage) => {
		const { art } = stage.cast.gift;
		if (at < 14) return { look: [1, 1], eyes: "wide", mouth: "open", props: [...emerging(stage, at / 2), ...box] };
		const age = at - 14;
		// A lap over his head, and away.
		const angle = age * 0.13;
		const here: Pixel =
			age < 48
				? [Math.round(13 + 24 * Math.cos(angle)), Math.round(-3 - 9 * Math.sin(angle * 1.5) + (age < 10 ? 9 - age : 0))]
				: [Math.round(37 + (age - 48) * 3), -4 - (age - 48)];
		const back = Math.sin(angle) > 0 && age < 24;
		return {
			look: toward(here),
			eyes: age < 6 ? "wide" : "open",
			mouth: age < 6 ? "open" : "laugh",
			props: [...standing(back ? flip(art) : art, here[0], here[1] + 3 + (at % 4 < 2 ? 0 : 1)), ...box],
		};
	},
	// On a spring.
	jump: (at, stage) => {
		const out = at >= 10 && at < 60;
		const up = out ? Math.round(9 + 5 * Math.exp(-(at - 10) / 12) * Math.cos((at - 10) * 0.8)) : 0;
		const x = HOLE[0] + (out ? Math.round(1.5 * Math.sin(at * 0.5)) : 0);
		return {
			...(at >= 10 && at < 17 ? hopAt(at - 10) : {}),
			look: [1, at > 12 ? -1 : 1],
			sway: at >= 10 && at < 24 ? -1 : 0,
			eyes: at < 10 ? "half" : at < 28 ? "wide" : at < 60 ? "happy" : "open",
			mouth: at < 10 ? "flat" : at < 28 ? "open" : at < 60 ? "laugh" : "smirk",
			props: [
				...(out
					? [
							dots(
								"N",
								Array.from({ length: up }, (_, step): Pixel => [HOLE[0] + ([-1, 0, 1, 0][step % 4] ?? 0), HOLE[1] - step]),
							),
							...standing(stage.cast.gift.art, x, HOLE[1] - up),
						]
					: []),
				...(out && at < 16 ? rays([HOLE[0], 2], 9, 11, "S", 8) : []),
				...box,
			],
		};
	},
	play: (at, stage) => ({
		...(at > 16 ? rock(at, 3) : {}),
		look: [1, 1],
		eyes: at < 16 ? "open" : at % 32 < 18 ? "closed" : "happy",
		mouth: at < 16 ? "open" : at % 12 < 6 ? "laugh" : "smile",
		props: [
			...emerging(stage, rise(at, 72, 7, 2) + (at > 16 && at % 6 < 3 ? 1 : 0), HOLE[0]),
			...(at > 16 ? [...notes([42, 4], at - 16, 1), ...notes([31, 2], at - 10)] : []),
			...box,
		],
	}),
	// Light comes up through the hole.
	glow: (at, stage) => {
		const up = rise(at - 10, 58, 13, 2);
		const lit = at >= 6 && at < 68;
		return {
			look: [1, up > 9 ? -1 : 1],
			eyes: at < 6 ? "open" : at < 40 ? "wide" : "happy",
			mouth: at < 40 ? "open" : "laugh",
			props: [...(lit ? [beam(HOLE[0], [-12, 11], [12, 4])] : []), ...emerging(stage, up), ...(up > 9 ? glints([HOLE[0], 3], at, 9, "E") : []), ...box],
		};
	},
	// All at once.
	burst: (at, stage) => {
		const { art } = stage.cast.gift;
		const out = at - 12;
		const y = 8 - Math.round(16 * Math.sin(Math.min(1, out / 44) * Math.PI));
		return {
			look: [1, out > 4 ? -1 : 1],
			lift: 0,
			sink: out === 0 ? 2 : 0,
			sway: at < 12 ? 0 : at < 20 ? -1 : 0,
			eyes: at < 12 ? "open" : at < 22 ? "wide" : "happy",
			mouth: at < 12 ? "flat" : at < 22 ? "open" : "laugh",
			props: [
				...(out >= 0 && out < 44 ? standing(art, HOLE[0], y) : []),
				...(out >= 0 && out < 6 ? rays([HOLE[0], 8], out + 5, out * 2 + 7, "Y", 10) : []),
				...["C", "S", "H", "T", "Y"].flatMap((ink, index) => burst(ink as "C", [HOLE[0], 9], out - index, index * 9 + 1, 9)),
				...stamp(BOX, 29 + (at > 6 && at < 12 && at % 2 ? 1 : 0), 11),
			],
		};
	},
	// One, two, three, and none of them looks back.
	march: (at, stage) => {
		const { art } = stage.cast.gift;
		const walkers = [0, 1, 2].flatMap((index) => {
			const age = at - index * 9;
			if (age < 0) return [];
			const x = age < 6 ? 36 + age * 1.6 : 45 + (age - 6) * 0.55;
			const y = age < 6 ? 12 - Math.round(6 * Math.sin((age / 6) * Math.PI)) + Math.round((age / 6) * 8) : 20 - (Math.floor(age / 2) % 2);
			return x > 66 ? [] : standing(art, x, y);
		});
		return {
			look: [1, 1],
			eyes: at < 20 ? "wide" : at < 50 ? "open" : "happy",
			mouth: at < 20 ? "open" : "laugh",
			sink: Math.floor(at / 2) % 2 ? 1 : 0,
			props: [...box, ...walkers],
		};
	},
};

export const unboxing: Scene = {
	rest: () => ({ props: box, look: [1, 1] }),
	acts: [
		{
			// He gives it a knock, and out it comes.
			length: 92,
			play: (at, stage) => {
				if (at < 20) {
					const knocking = at >= 8 && at < 16;
					return {
						look: [1, 1],
						mouth: "flat",
						eyes: "open",
						sway: knocking && at % 4 < 2 ? 1 : 0,
						props: stamp(BOX, 29 + (knocking && at % 4 === 1 ? 1 : 0), 11),
						busy: true,
					};
				}
				return { sink: 0, ...WAYS[stage.cast.gift.way](at - 20, stage), busy: true };
			},
		},
		{
			// It is a good hat.
			length: 88,
			play: (at) => {
				if (at < 8) return { look: [1, 1], sway: 1, sink: 2 };
				if (at >= 80) return { ...hopAt(at - 80), props: box };
				const peeking = at >= 36 && at < 70;
				return {
					props: [],
					worn: stamp(
						[
							"DDDDDDDDDDDDDDDDDDDD",
							"WWWWWWWWWSSWWWWWWWWW",
							"WWWWWWWWWSSWWWWWWWWW",
							"WWWWWWWWWSSWWWWWWWWW",
							"WWWWWWWWWWWWWWWWWWWW",
							"WWWWWWWWWWWWWWWWWWWW",
							"WWWWWWWWWWWWWWWWWWWW",
							"DDDDDDDDDDDDDDDDDDDD",
						],
						3,
						peeking ? -7 : -1,
					),
					look: peeking ? (at % 20 < 10 ? [-1, 1] : [1, 1]) : AHEAD,
					mouth: peeking ? "laugh" : "smile",
					sway: !peeking && at < 36 ? rock(at, 4).sway : 0,
					busy: true,
				};
			},
		},
		{
			// Nothing in it but a moth.
			length: 84,
			play: (at) => {
				const flown = at - 20;
				const moth: Pixel = [Math.round(36 + 4 * Math.sin(flown * 0.45)), 8 - Math.floor(flown / 1.6)];
				const out = flown >= 0 && flown < 34;
				return {
					look: out ? toward([moth[0], moth[1] - 2]) : at > 66 ? AHEAD : [1, 1],
					eyes: out && flown < 6 ? "wide" : at > 58 ? "half" : "open",
					mouth: out ? "open" : at > 58 ? "sad" : "flat",
					props: [
						...box,
						...(out
							? stamp(at % 2 ? ["NN...NN", "NNN.NNN", ".NNKNN.", "...K..."] : [".......", "...K...", ".NNKNN.", "NNN.NNN"], moth[0] - 3, moth[1] - 2)
							: []),
					],
					busy: true,
				};
			},
		},
		{
			// With a wheel on each end it is a car.
			length: 88,
			when: "day",
			play: (at) => {
				if (at < 8) return { look: [1, 1], sway: 1, sink: 2 };
				if (at >= 80) return { ...hopAt(at - 80), props: box };
				const wheel = at % 4 < 2 ? [".KK.", "KEUK", "KUEK", ".KK."] : [".KK.", "KUEK", "KEUK", ".KK."];
				const bump = at % 10 < 2 ? 1 : 0;
				return {
					look: [1, 1],
					lift: 2 + bump,
					eyes: at % 40 > 30 ? "happy" : "fierce",
					mouth: "laugh",
					sway: at % 20 < 10 ? 1 : 0,
					sink: 0,
					behind: [3, 9, 15].map((y, index): Layer => {
						const x = 34 - ((at * 5 + index * 17) % 60);
						return line("N", [x - 6, y], [x, y]);
					}),
					held: stamp(
						[
							"DDDDDDDDDDDDDDDDDDDDDDDDDDDD",
							"WWWWWWWWWWWWWCCWWWWWWWWWWWYY",
							"WWWWWWWWWWWWWCCWWWWWWWWWWWYY",
							"WWWWWWWWWWWWWCCWWWWWWWWWWWWW",
							"DDDDDDDDDDDDDDDDDDDDDDDDDDDD",
						],
						-1,
						16,
					),
					props: [...stamp(wheel, 2, 17), ...stamp(wheel, 20, 17), ...burst("N", [-3, 19], at % 9, at, 3)],
					busy: true,
				};
			},
		},
		{
			// Two eyes in the dark. He puts the lid down.
			length: 88,
			when: "night",
			play: (at) => {
				const eyes = at >= 12 && at < 50 && at % 14 > 1;
				const shut = at >= 56;
				return {
					look: at < 66 ? [1, 1] : AHEAD,
					sway: at >= 16 && at < 34 ? 1 : at >= 36 && at < 50 ? -1 : 0,
					sink: at === 36 || at === 56 ? 2 : 0,
					eyes: at < 34 ? "open" : at < 56 ? "wide" : at < 66 ? "squeezed" : "calm",
					mouth: at < 34 ? "flat" : at < 56 ? "wavy" : at < 66 ? "grit" : "smile",
					props: [
						...(eyes ? stamp([".YY...YY.", ".YP...YP."], 32 + (at % 28 > 18 ? 1 : 0), at < 34 ? 11 : 10) : []),
						...stamp(shut ? ["..............", "DDDDDDDDDDDDDD", ...CARTON] : BOX, 29 + (at >= 58 && at < 72 && at % 4 === 0 ? 1 : 0), 11),
						...(at >= 58 && at < 72 && at % 8 < 4
							? [
									dots("N", [
										[29, 9],
										[43, 9],
										[36, 8],
									]),
								]
							: []),
					],
					busy: true,
				};
			},
		},
	],
};
