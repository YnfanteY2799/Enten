import {
	AHEAD,
	between,
	breathe,
	burst,
	glints,
	hopAt,
	notes,
	onHead,
	progress,
	rays,
	rock,
	standing,
	stars,
	sun,
	wisps,
	type Scene,
	type SceneFrame,
	type Stage,
} from "../acting.ts";
import { dots, line, stamp, type Layer, type Pixel } from "../sprites.ts";

import type { HaulEnd } from "../casts.ts";

const ROD_TIP: Pixel = [38, 0];

const water = (frame: number): Array<Layer> => [
	dots(
		"A",
		[30, 31, 32, 35, 36, 39, 40, 41, 44].map((x) => [x + (Math.floor(frame / 5) % 3), 20] as const),
	),
	dots(
		"A",
		[33, 34, 37, 38, 42, 43].map((x) => [x - (Math.floor(frame / 5) % 3), 19] as const),
	),
];

/** The rod in his raised hand and the line down to `end`. */
const tackle = (end: number, frame: number, { float = true, lift = 0 } = {}): Partial<SceneFrame> => ({
	pose: "wave",
	beat: 0,
	lift,
	behind: [line("W", [25, 12 - lift], ROD_TIP), line("D", [25, 13 - lift], [30, 8 - Math.round(lift * 0.6)])],
	props: [...water(frame), line("N", [ROD_TIP[0], 1], [ROD_TIP[0], end]), ...(float ? stamp(["HH", "EE"], ROD_TIP[0] - 1, end) : [])],
});

/** The catch on the end of the line. */
const hooked = ({ cast }: Stage, end: number): Array<Layer> => {
	const { art } = cast.haul;
	return standing(art, ROD_TIP[0], end + art.length);
};
/** The line without a float, `end` rows down, and more things around it. */
const reel = (end: number, frame: number, props: ReadonlyArray<Layer> = [], lift = 0): Partial<SceneFrame> => {
	const pulled = tackle(end, frame, { float: false, lift });
	return { ...pulled, props: [...(pulled.props ?? []), ...props] };
};

/** What becomes of the catch, from the moment it is up. About 60 frames. */
const HAULS: Record<HaulEnd, (at: number, stage: Stage) => Partial<SceneFrame>> = {
	// Right in the face.
	squirt: (at, stage) => {
		const jet = at >= 14 && at < 26;
		const reach = progress(at, 14, 17);
		return {
			...reel(4, stage.frame, [
				...hooked(stage, 4),
				...(jet
					? [
							line("A", [34, 9], between([34, 9], [22, 8], reach)),
							line("A", [34, 10], between([34, 10], [22, 10], reach)),
							...burst("A", [21, 8], (at - 16) % 5, at),
						]
					: []),
				...(at >= 26
					? [
							dots("A", [
								[3, 14 + (at % 6)],
								[22, 13 + ((at + 3) % 7)],
								[12, 13 + ((at + 1) % 6)],
							]),
						]
					: []),
			]),
			look: [1, 1],
			eyes: jet ? "squeezed" : at < 14 ? "open" : at < 44 ? "half" : "calm",
			mouth: jet ? "grit" : at < 14 ? "laugh" : at < 44 ? "flat" : "smirk",
			sway: jet ? -1 : 0,
		};
	},
	// So proud that he lets it go.
	free: (at, stage) => {
		if (at < 28) return { ...reel(4, stage.frame, hooked(stage, 4), hopAt(at % 14).lift), look: [1, -1], eyes: at > 12 ? "happy" : "open", mouth: "laugh" };
		const fall = 4 + (at - 28) * 3;
		return {
			...reel(6, stage.frame, [...(fall < 16 ? hooked(stage, fall) : []), ...burst("A", [38, 18], at - 32, 6, 9)]),
			look: [1, 1],
			mouth: at > 44 ? "smile" : "flat",
		};
	},
	shine: (at, stage) => ({
		...reel(3, stage.frame, [
			...hooked(stage, 3),
			...(at > 6 ? glints([ROD_TIP[0], 8], at, 9) : []),
			...(at % 16 < 8 && at > 10 ? rays([ROD_TIP[0], 8], 9, 11, "Y", 8) : []),
		]),
		look: [1, at < 40 ? 1 : -1],
		eyes: at < 16 ? "wide" : at < 44 ? "open" : "happy",
		mouth: at < 16 ? "open" : "laugh",
	}),
	// It still works.
	play: (at, stage) => ({
		...reel(4, stage.frame, [
			...hooked(stage, 4),
			dots("A", [
				[36, 14 + (at % 6)],
				[40, 14 + ((at + 3) % 6)],
			]),
			...(at > 10 ? [...notes([42, 4], at - 10, 1), ...notes([32, 2], at - 5)] : []),
		]),
		...(at > 10 ? rock(at, 3) : {}),
		look: [1, 1],
		eyes: at < 10 ? "wide" : at % 24 < 12 ? "closed" : "happy",
		mouth: at < 10 ? "open" : at % 12 < 6 ? "laugh" : "smile",
	}),
	eat: (at, stage) => {
		if (at < 12) return { ...reel(4, stage.frame, hooked(stage, 4)), look: [1, 1], eyes: "wide", mouth: "blep" };
		const left = stage.cast.haul.art.slice(Math.min(stage.cast.haul.art.length, Math.floor((at - 14) / 14) * 3));
		return {
			props: water(stage.frame),
			pose: left.length > 0 ? "hold" : "sit",
			held: standing(left, 13, 19),
			look: AHEAD,
			eyes: left.length > 0 ? ((at - 14) % 14 < 3 ? "open" : "closed") : "happy",
			mouth: left.length > 0 ? ((at - 14) % 14 < 3 ? "yawn" : at % 4 < 2 ? "flat" : "smile") : "laugh",
		};
	},
	// It suits him.
	wear: (at, stage) => {
		if (at < 10) return { ...reel(4, stage.frame, hooked(stage, 4)), look: [1, 1], mouth: "open" };
		return {
			...tackle(17, stage.frame),
			worn: onHead(stage.cast.haul.art, at < 13 ? at - 13 : 0),
			look: at < 26 ? [0, -1] : AHEAD,
			sway: at >= 26 ? (rock(at, 4).sway ?? 0) : 0,
			sink: at === 13 || at === 14 ? 2 : 0,
			eyes: at < 18 ? "wide" : at < 26 ? "open" : "happy",
			mouth: at < 26 ? "flat" : "laugh",
		};
	},
	// He looked inside.
	bite: (at, stage) => {
		if (at < 14) return { ...reel(4, stage.frame, hooked(stage, 4)), look: [1, 1], eyes: "wide", mouth: "laugh" };
		const stuck = at < 48;
		return {
			props: [...water(stage.frame), ...(at >= 48 ? standing(stage.cast.haul.art, 36, Math.min(26, 6 + (at - 48) * 3)) : [])],
			worn: stuck ? standing(stage.cast.haul.art, 13, 8 + (at % 6 < 3 ? 0 : 1)) : [],
			pose: stuck && at % 6 < 3 ? "cheer" : "sit",
			beat: at % 2 ? 1 : 0,
			sway: stuck ? (at % 4 < 2 ? 1 : -1) : 0,
			sink: stuck ? 1 : 0,
			look: [1, 1],
			eyes: at < 56 ? "squeezed" : "half",
			mouth: stuck ? "grit" : "flat",
		};
	},
	sad: (at, stage) => {
		if (at < 36)
			return {
				...reel(4, stage.frame, [
					...hooked(stage, 4),
					dots("A", [
						[37, 13 + (at % 6)],
						[40, 14 + ((at + 3) % 6)],
					]),
				]),
				look: [1, 1],
				eyes: at < 10 ? "open" : at % 12 < 2 ? "closed" : "half",
				mouth: at < 10 ? "open" : "sad",
			};
		return {
			...reel(6, stage.frame, [...(at < 40 ? hooked(stage, 4 + (at - 36) * 4) : []), ...burst("A", [38, 18], at - 40, 3)]),
			eyes: "half",
			look: at > 48 ? AHEAD : [1, 1],
			mouth: "flat",
		};
	},
	// Everything on the line is live.
	zap: (at, stage) => {
		const live = at >= 10 && at < 32;
		return {
			...reel(4, stage.frame, [
				...hooked(stage, 4),
				...(live
					? [
							dots(
								"Y",
								[0, 1, 2, 3, 4, 5].map((step): Pixel => [ROD_TIP[0] - step * 2 - (at % 2), 1 + step * 2 + ((at + step) % 2)]),
							),
							...stamp(at % 2 ? ["Y..", ".YY", "Y.."] : ["..Y", "YY.", "..Y"], -5, 3),
							...stamp(at % 2 ? ["..Y", "YY.", "..Y"] : ["Y..", ".YY", "Y.."], -3, 12),
						]
					: []),
				...(at >= 32 ? wisps([13, 0], at, 4) : []),
			]),
			look: [1, 1],
			sway: live ? (at % 2 ? 1 : -1) : 0,
			eyes: live ? "wide" : at < 10 ? "open" : at < 46 ? "crossed" : "half",
			mouth: live ? "grit" : at < 10 ? "laugh" : "wavy",
		};
	},
	// It has him.
	tug: (at, stage) => ({ ...tackle(20, stage.frame), sway: 1, sink: at % 4 < 2 ? 2 : 1, eyes: "squeezed", mouth: "grit" }),
	// Somebody else saw it too.
	steal: (at, stage) => {
		const here = at < 22 ? between([-20, -14], [36, 1], at / 22) : between([36, 1], [66, -20], (at - 22) / 16);
		const wings = stage.cast.flyer.art[at % 2] ?? stage.cast.flyer.art[0] ?? [];
		return {
			...reel(at < 22 ? 4 : 2, stage.frame, [
				...(at < 22 ? hooked(stage, 4) : at < 38 ? standing(stage.cast.haul.art, here[0], here[1] + 9) : []),
				...(at < 38 ? stamp(wings, here[0] - 6, here[1] - 4) : []),
			]),
			look: at < 38 ? [here[0] < 8 ? -1 : 1, -1] : [1, 1],
			eyes: at < 16 ? "happy" : at < 30 ? "wide" : "half",
			mouth: at < 16 ? "laugh" : at < 30 ? "open" : at < 46 ? "sad" : "flat",
			sink: at > 38 ? breathe(at) : 0,
		};
	},
};

export const fishing: Scene = {
	rest: ({ frame, night }) => ({
		...tackle(17 + (Math.floor(frame / 6) % 2), frame),
		look: [1, 1],
		// The moon lies on the water.
		...(night
			? {
					behind: [
						...(tackle(17, frame).behind ?? []),
						dots("Y", [
							[46, 19],
							[47, 19],
							[48, 19],
							[45 + (Math.floor(frame / 8) % 3), 20],
							[48, 20],
							[47, 18],
						]),
					],
				}
			: {}),
	}),
	acts: [
		{
			// A bite, a pull, and what is it?
			length: 104,
			play: (at, stage) => {
				if (at < 20) return {};
				if (at < 30)
					return {
						...tackle(18 + (at % 2), stage.frame),
						eyes: at < 23 ? "wide" : "fierce",
						mouth: at < 23 ? "open" : "grit",
						sink: at % 2 ? 1 : 0,
						sway: at % 2 ? 1 : 0,
						busy: true,
					};
				const up = at - 30;
				if (up < 6)
					return {
						...reel(Math.max(4, 17 - up * 3), stage.frame, hooked(stage, Math.max(4, 17 - up * 3)), hopAt(up).lift),
						look: [1, 1],
						eyes: "squeezed",
						mouth: "grit",
						busy: true,
					};
				return { sink: 0, ...HAULS[stage.cast.haul.end](up - 6, stage), busy: true };
			},
		},
		{
			// Something very big. It keeps the line.
			length: 96,
			play: (at, { frame, cast }) => {
				if (at < 14) return {};
				if (at < 44) {
					const fin = 30 + ((at * 2) % 20);
					return {
						...tackle(19, frame),
						props: [
							...(tackle(19, frame).props ?? []),
							...stamp(["..CC", ".CCC", "CCCC"], fin, 17),
							dots("A", [
								[fin - 1, 19],
								[fin + 4, 19],
							]),
						],
						look: [1, 1],
						sway: at % 4 < 2 ? 1 : 0,
						sink: at % 4 < 2 ? 2 : 1,
						eyes: at < 18 ? "wide" : at % 10 < 5 ? "squeezed" : "fierce",
						mouth: "grit",
						busy: true,
					};
				}
				if (at < 60) return { pose: "flop", props: water(frame), look: [1, 1], sink: 0, eyes: at < 52 ? "crossed" : "half", mouth: "wavy", busy: true };
				return {
					pose: "sit",
					props: water(frame),
					look: at < 80 ? [1, 1] : AHEAD,
					eyes: at < 72 ? "half" : "calm",
					mouth: at < 72 ? "sad" : "smirk",
					sink: cast.haul.end === "tug" ? 1 : breathe(at),
					busy: true,
				};
			},
		},
		{
			// He nods off, and so he misses it.
			length: 96,
			play: (at, { frame }) => {
				const biting = at >= 50 && at < 66;
				if (at < 66)
					return {
						...tackle(biting ? 18 + (at % 2) : 17, frame),
						eyes: at < 14 ? "half" : "closed",
						mouth: at % 24 < 12 ? "flat" : "open",
						sink: at % 24 < 12 ? 2 : 1,
						busy: true,
					};
				if (at < 72) return { ...tackle(at < 69 ? 10 : 14, frame, { lift: hopAt(at - 65).lift }), eyes: "wide", mouth: "open", busy: true };
				return { ...tackle(17, frame), look: at % 16 < 8 ? [1, 1] : [-1, 1], mouth: at > 82 ? "blep" : "flat", busy: true };
			},
		},
		{
			// No bites, but the sun is nice.
			length: 80,
			when: "day",
			play: (at, { frame, worn }) => {
				const shades = at >= 10 && at < 72;
				return {
					...tackle(17 + (Math.floor(frame / 6) % 2), frame),
					behind: [...sun(at, 80), ...(tackle(17, frame).behind ?? [])],
					eyes: "closed",
					mouth: at > 30 && at < 46 ? "blep" : "smile",
					sway: shades ? -1 : 0,
					sink: breathe(frame, 28),
					worn: shades ? stamp(["KKKKKKKKKKKKKKKKKKKKKK", ".KKUKKK........KKUKKK.", ".KUKKKK........KUKKKK.", "..KKKK..........KKKK.."], 2, 1) : worn,
					busy: true,
				};
			},
		},
		{
			// He has caught the moon. It is wet, and he hangs it back up.
			length: 104,
			when: "night",
			play: (at, { frame }) => {
				const moon = ["..YYYY..", ".YYYYYY.", "YYSYYYYY", "YYYYYSYY", "YSYYYYYY", "YYYYYYYY", ".YYSYYY.", "..YYYY.."];
				if (at < 12) return {};
				const end = at < 24 ? 18 - (at - 12) : 5;
				if (at < 60)
					return {
						...reel(end, frame, [...stamp(moon, 34, end + 1), ...(at > 26 ? glints([38, 10], at, 9) : [])]),
						behind: [...(tackle(17, frame).behind ?? []), ...(at > 24 ? stars(at, 3) : [])],
						look: [1, 1],
						eyes: at < 24 ? "fierce" : at < 38 ? "wide" : "happy",
						mouth: at < 24 ? "grit" : at < 38 ? "open" : "laugh",
						busy: true,
					};
				const up = at - 60;
				return {
					...reel(3, frame, stamp(moon, 34, Math.max(-14, 6 - up))),
					behind: [...(tackle(17, frame).behind ?? []), ...stars(at, 5)],
					look: [1, -1],
					eyes: "open",
					mouth: "smile",
					sink: breathe(at),
					busy: true,
				};
			},
		},
	],
};
