import { breathe, picture, rock, stars, type Scene, type SceneFrame } from "../acting.ts";
import { dots, stamp, type Pixel } from "../sprites.ts";

import type { Rows } from "../casts.ts";

const STAR = ["..S..", ".SSS.", "SSESS", ".SSS.", "..S.."];

/** Three of them in a ring over his head: half of the ring goes behind him. */
function orbit(at: number, rows: Rows, speed: number): Pick<SceneFrame, "behind" | "props"> {
	const wide = Math.floor((rows[0]?.length ?? 5) / 2);
	const ring = [0, 1, 2].map((index) => {
		const angle = at * speed + (index * Math.PI * 2) / 3;
		return { layers: stamp(rows, Math.round(13 - wide + 16 * Math.cos(angle)), Math.round(1 + 3 * Math.sin(angle))), front: Math.sin(angle) > 0 };
	});
	return {
		behind: ring.filter(({ front }) => !front).flatMap(({ layers }) => layers),
		props: ring.filter(({ front }) => front).flatMap(({ layers }) => layers),
	};
}

export const dizzy: Scene = {
	solo: true,
	// What he hunts has the laugh now.
	rest: ({ frame, cast }) => ({
		pose: "flop",
		eyes: "crossed",
		mouth: "wavy",
		sink: breathe(frame, 28),
		...orbit(frame, picture(cast.prey.art, frame, 2), 0.2),
		busy: true,
	}),
	acts: [
		{ length: 48, play: () => ({}) },
		{
			// What hit him? This did.
			length: 80,
			play: (at, { cast }) => {
				const { art } = cast.haul;
				const y = at < 8 ? -30 + at * 4 : at < 12 ? (([0, -4, -5, -2] as const)[at - 8] ?? 0) : 0;
				const onIt = at < 60;
				return {
					behind: [],
					props: [],
					sink: at === 8 || at === 9 ? 2 : breathe(at, 28) ? 1 : 0,
					worn: onIt ? stamp(art, 13 - Math.floor((art[0]?.length ?? 0) / 2), 4 - art.length + y) : [],
					eyes: at < 8 ? "half" : at < 30 ? "squeezed" : at < 60 ? "half" : "crossed",
					look: [0, -1],
					mouth: at < 8 ? "flat" : at < 30 ? "grit" : "sad",
				};
			},
		},
		{
			// Up… no. Not yet.
			length: 72,
			play: (at) => {
				if (at < 16) return { eyes: "squeezed", mouth: "grit", behind: [], props: [] };
				if (at < 48) return { pose: "sit", eyes: "half", mouth: "flat", ...rock(at, 5), look: at % 20 < 10 ? [-1, 1] : [1, 1], behind: [], props: [] };
				if (at < 54) return { pose: "sit", eyes: "crossed", mouth: "open", sink: 2, behind: [], props: [] };
				return {
					mouth: "sad",
					...(at < 58
						? {
								props: [
									dots(
										"N",
										[-5, -3, 29, 31].map((x): Pixel => [x + (x < 0 ? 54 - at : at - 54), 19]),
									),
								],
							}
						: {}),
				};
			},
		},
		{ length: 72, when: "day", play: (at) => orbit(at, at % 6 < 3 ? ["VV.VV", ".VKV.", "..S.."] : [".....", "VVKVV", "V.S.V"], 0.16) },
		{ length: 72, when: "night", play: (at) => ({ ...orbit(at, STAR, 0.16), behind: [...stars(at, 6), ...orbit(at, STAR, 0.16).behind] }) },
	],
};
