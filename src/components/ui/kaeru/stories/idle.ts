import { AHEAD, breathe, glints, hopAt, notes, onHead, progress, rise, rock, stars, sun, type Scene, type SceneFrame } from "../acting.ts";
import { dots, stamp } from "../sprites.ts";

/** Both hands free, mouth wide open, eyes shut. */
export const yawn = (at: number): Partial<SceneFrame> =>
	at < 6
		? { eyes: "half", mouth: "flat" }
		: at < 20
			? { eyes: "closed", mouth: "yawn", sink: 0 }
			: at < 30
				? { eyes: "half", mouth: "flat", sink: 1 }
				: { eyes: at % 4 < 2 ? "closed" : "open" };

export const idle: Scene = {
	rest: () => ({}),
	acts: [
		{
			// Hello.
			length: 36,
			play: (at) => ({
				pose: at < 30 ? "wave" : "sit",
				beat: at % 6 < 3 ? 0 : 1,
				sway: at > 6 && at < 28 ? (at % 12 < 6 ? 1 : 0) : 0,
				eyes: at > 14 && at < 26 ? "happy" : "open",
				look: AHEAD,
				mouth: "laugh",
			}),
		},
		{
			// He brought something back for you.
			length: 76,
			play: (at, { cast }) => {
				if (at < 10) return { eyes: "open", look: [-1, 1], sway: -1, sink: at > 5 ? 2 : 1, mouth: "smirk", busy: true };
				if (at >= 70) return {};
				const up = Math.round(progress(at, 10, 14) * 4);
				return {
					pose: "cheer",
					beat: at % 12 < 6 ? 0 : 1,
					look: at % 40 < 26 ? [0, -1] : AHEAD,
					eyes: at > 34 && at < 50 ? "happy" : "open",
					mouth: "laugh",
					sink: at < 14 ? 1 : 0,
					worn: onHead(cast.haul.art, -up),
					props: at > 16 ? glints([13, -6], at, 13) : [],
					busy: true,
				};
			},
		},
		{
			// Two steps left, two steps right, and a jump.
			length: 64,
			play: (at) => {
				const beat = Math.floor(at / 4) % 8;
				if (beat === 7)
					return { ...hopAt(at % 4), pose: "cheer", lift: [2, 4, 3, 1][at % 4] ?? 0, eyes: "happy", mouth: "laugh", props: notes([30, 8], at, 1), busy: true };
				return {
					pose: beat % 2 ? "wave" : "sit",
					mirror: beat % 4 === 3,
					beat: at % 4 < 2 ? 0 : 1,
					sway: beat < 4 ? (beat % 2 ? -1 : 0) : beat % 2 ? 1 : 0,
					sink: beat % 2 ? 0 : 1,
					eyes: "open",
					look: AHEAD,
					mouth: "smile",
					props: notes([30, 8], at, 1),
					busy: true,
				};
			},
		},
		{ length: 36, play: yawn },
		{ length: 20, play: (at) => ({ puffed: at % 10 < 6, eyes: at % 10 < 6 ? "closed" : "open", mouth: "smile", sink: 0 }) },
		{ length: 40, play: (at) => ({ mouth: at > 8 ? "blep" : "smile", look: at > 8 && at < 30 ? AHEAD : [1, 1], sway: at > 16 && at < 28 ? 1 : 0 }) },
		{
			// A noise behind him. He checks, and is not convinced.
			length: 56,
			play: (at) => {
				if (at < 6) return { eyes: "wide", mouth: "flat", look: AHEAD, sink: 0, busy: true };
				if (at < 30) return { pose: "back", sway: at < 14 ? 0 : at < 22 ? -1 : 1, sink: at === 6 || at === 29 ? 2 : 0, busy: true };
				return { eyes: at < 46 ? "half" : "calm", look: at < 38 ? [-1, 1] : AHEAD, mouth: "flat", sink: at === 30 ? 2 : breathe(at), busy: true };
			},
		},
		{
			// The sun is out, and so are the shades.
			length: 88,
			when: "day",
			play: (at, { frame }) => {
				const shades = at >= 14 && at < 78;
				return {
					behind: sun(at, 88),
					eyes: at < 14 ? "half" : "open",
					look: [-1, -1],
					mouth: shades ? (at > 40 && at < 56 ? "smirk" : "smile") : "flat",
					sway: shades ? -1 : 0,
					sink: breathe(frame, 28),
					worn: shades
						? stamp(["KKKKKKKKKKKKKKKKKKKKKK", ".KKUKKK........KKUKKK.", ".KUKKKK........KUKKKK.", "..KKKK..........KKKK.."], 2, at < 16 ? at - 16 : 1)
						: [],
					busy: true,
				};
			},
		},
		{
			// He counts the stars, and loses count.
			length: 96,
			when: "night",
			play: (at) => {
				const count = Math.min(7, Math.floor(at / 8));
				if (at < 60) return { pose: "back", behind: stars(at, rise(at, 200, 7, 6)), sway: ([-1, 0, 1, 0] as const)[count % 4] ?? 0, busy: true };
				return {
					behind: stars(at, Math.max(0, Math.floor((96 - at) / 5))),
					sink: at === 60 ? 2 : breathe(at),
					eyes: at < 72 ? "wide" : "calm",
					mouth: at < 72 ? "flat" : at < 84 ? "wavy" : "smile",
					look: at < 72 ? AHEAD : [0, -1],
					props: at < 74 ? stamp(["NNN", "..N", ".N.", "...", ".N."], 28, -4) : [],
					busy: true,
				};
			},
		},
		{
			// Follow the bubble. No: a somersault, nearly.
			length: 44,
			play: (at) => {
				if (at < 8) return { sink: 2, eyes: "fierce", mouth: "flat", busy: true };
				if (at < 15) return { ...hopAt(at - 8), lift: ([0, 5, 9, 11, 9, 5, 0] as const)[at - 8] ?? 0, eyes: "squeezed", mouth: "grit", busy: true };
				if (at < 32)
					return {
						pose: "flop",
						eyes: at < 22 ? "crossed" : "half",
						mouth: at < 22 ? "wavy" : "flat",
						sink: 0,
						props:
							at < 19
								? [
										dots("N", [
											[-3 - at + 15, 19],
											[28 + at - 15, 19],
											[-4 - at + 15, 18],
											[29 + at - 15, 18],
										]),
									]
								: [],
						busy: true,
					};
				return { ...rock(at, 3), eyes: "happy", mouth: "laugh", busy: true };
			},
		},
	],
};
