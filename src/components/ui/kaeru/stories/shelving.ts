import { AHEAD, between, breathe, burst, glints, hopAt, progress, rock, type Scene, type SceneFrame, type Stage } from "../acting.ts";
import { dots, line, stamp, type Ink, type Layer, type Pixel } from "../sprites.ts";

/** The bookcase at his side: two boards with nothing on them. */
const LEFT = 30;
const BOARDS = [10, 19] as const;
const CASE: ReadonlyArray<Layer> = [
	...stamp(["DDDDDDDDDDDDDDDDDD"], LEFT, 1),
	line("W", [LEFT, 2], [LEFT, 20]),
	line("W", [LEFT + 17, 2], [LEFT + 17, 20]),
	...BOARDS.flatMap((y) => stamp(["DDDDDDDDDDDDDDDDDD"], LEFT, y)),
];

/** A book on its feet, three pixels wide. The band on its back is what tells it from a brick. */
const upright = (ink: Ink, high: number): Array<string> =>
	Array.from({ length: high }, (_, row) => (row === 1 ? `${ink}S${ink}` : row === high - 1 ? "UUU" : ink.repeat(3)));
/** The same on its side. */
const flat = (ink: Ink, wide = 14): Array<string> => [ink.repeat(wide), `${ink}${"V".repeat(wide - 1)}`, ink.repeat(wide)];

const BOOKS: ReadonlyArray<{ ink: Ink; high: number; x: number }> = [
	{ ink: "C", high: 7, x: LEFT + 2 },
	{ ink: "T", high: 6, x: LEFT + 6 },
	{ ink: "G", high: 7, x: LEFT + 10 },
];

/** A book in his hands, open, with the page that turns at `turn` of its way (0 to 3). */
const open = (turn = 0): Array<Layer> => [
	...stamp(["CCCCCCCCCCCCCC", "CVVVVVVNVVVVVC", "CVNNNVVNVNNNVC", "CVVVVVVNVVVVVC", "CVNNVVVNVNNVVC", "CCCCCCCCCCCCCC"], 6, 14),
	...(turn > 0 ? [line("E", [13, 14], [13 + (2 - turn) * 4, 11])] : []),
];

/** Three books thrown onto the top board, `at` frames in. Each flies for ten frames. */
function flying(at: number, stand: number): Array<Layer> {
	return BOOKS.flatMap(({ ink, high, x }, index) => {
		const age = at - index * 20 - 8;
		if (age < 0) return [];
		const t = progress(age, 0, 10);
		const to: Pixel = [x, BOARDS[0] - high];
		const [px, py] = between([12, 8], to, t);
		const arc = Math.round(9 * Math.sin(t * Math.PI));
		// The board gives way: they slide off its low end, the last one first.
		const slid = Math.max(0, stand - (BOOKS.length - 1 - index) * 4);
		const y = py - arc + Math.floor((slid * slid) / 9);
		return y + high > 21 ? [] : stamp(upright(ink, high), px + slid, y);
	});
}

/** He throws them on, one, two, three, and is proud of it for as long as the board holds. */
function fill(at: number): Partial<SceneFrame> {
	const throwing = at < 60;
	const beat = at % 20;
	const falling = Math.max(0, at - 82);
	return {
		pose: throwing ? (beat < 8 ? "hold" : "wave") : at < 82 ? "cheer" : "sit",
		held: throwing && beat < 8 ? stamp(flat(BOOKS[Math.floor(at / 20)]?.ink ?? "C", 12), 7, 14) : [],
		look: at < 104 ? [1, throwing ? -1 : 0] : AHEAD,
		eyes: throwing ? "open" : at < 82 ? "happy" : at < 104 ? "wide" : "half",
		mouth: throwing ? "smile" : at < 82 ? "laugh" : at < 104 ? "open" : "flat",
		sink: throwing && beat === 7 ? 2 : 0,
		props: [
			...CASE,
			...flying(at, falling),
			...(at >= 60 && at < 82 ? glints([LEFT + 8, 3], at, 9) : []),
			...(falling > 8 && falling < 20 ? burst("N", [LEFT + 21, 19], falling - 9, 5, 9) : []),
		],
		busy: true,
	};
}

export const shelving: Scene = {
	rest: () => ({ props: CASE, look: [1, 1] }),
	acts: [
		{ length: 116, play: fill },
		{
			// It is a good one. He reads with his whole face.
			length: 104,
			play: (at) => {
				const turning = at % 26;
				const page = Math.floor(at / 26);
				return {
					pose: "hold",
					held: open(turning < 6 ? 3 - Math.floor(turning / 2) : 0),
					look: [turning < 6 ? 0 : Math.floor(turning / 5) % 2 ? 1 : -1, 1],
					eyes: page === 1 ? "wide" : page === 3 ? "happy" : turning > 22 ? "closed" : "open",
					mouth: page === 1 ? "open" : page === 3 ? "laugh" : "flat",
					sink: page === 3 && turning % 6 < 3 ? 1 : 0,
					props: CASE,
					busy: true,
				};
			},
		},
		{
			// A pile on his head: how long can he hold it? This long.
			length: 96,
			play: (at) => {
				const high = Math.min(4, Math.floor(at / 10) + 1);
				const lean = at < 40 ? 0 : rock(at, 4).sway;
				const drop = Math.max(0, at - 70);
				const inks: ReadonlyArray<Ink> = ["C", "G", "T", "S"];
				return {
					look: at < 70 ? [0, -1] : [0, 1],
					eyes: at < 40 ? "open" : at < 70 ? "wide" : at < 84 ? "squeezed" : "half",
					mouth: at < 40 ? "smile" : at < 70 ? "wavy" : at < 84 ? "grit" : "smirk",
					sway: lean,
					sink: at % 10 === 0 && at < 40 ? 1 : 0,
					worn: drop > 0 ? [] : inks.slice(0, high).flatMap((ink, index) => stamp(flat(ink), 6 + (index % 2) + lean * Math.floor(index / 2), -3 - index * 3)),
					props: [
						...CASE,
						...(drop > 0 && drop < 16
							? inks.flatMap((ink, index) => {
									const y = -3 - index * 3 + Math.floor((drop * drop) / 6);
									return y > 17 ? [] : stamp(flat(ink), index % 2 ? 6 - drop * 2 : 6 + drop, y);
								})
							: []),
						...(drop > 10 && drop < 20 ? [...burst("N", [-6, 19], drop - 11, 3), ...burst("N", [24, 19], drop - 11, 8)] : []),
					],
					busy: true,
				};
			},
		},
		{
			// An empty shelf still needs dusting. It bites back.
			length: 92,
			when: "day",
			play: (at) => {
				const sneeze = at - 60;
				const x = LEFT + 3 + Math.round(5 + 5 * Math.sin(at * 0.5));
				if (sneeze < 0)
					return {
						look: [1, 0],
						sway: 1,
						eyes: at > 44 ? "half" : "open",
						mouth: at > 44 ? "wavy" : "smile",
						props: [
							...CASE,
							...stamp([".TTT.", "TTTTT", "TTTTT", ".TTT.", "..W..", "..W.."], x - 2, 4),
							...[0, 5, 10].flatMap((late) => burst("N", [x, 8], (at + late) % 15, late + Math.floor(at / 15), 4)),
						],
						busy: true,
					};
				return {
					...(sneeze >= 4 && sneeze < 11 ? hopAt(sneeze - 4) : {}),
					look: AHEAD,
					puffed: sneeze < 4,
					eyes: sneeze < 12 ? "squeezed" : sneeze < 22 ? "wide" : "happy",
					mouth: sneeze < 4 ? "flat" : sneeze < 12 ? "yawn" : sneeze < 22 ? "open" : "laugh",
					props: [...CASE, ...(sneeze >= 4 ? ["N", "V", "N"].flatMap((ink, index) => burst(ink as Ink, [13, 9], sneeze - 4 - index, index * 7 + 2, 9)) : [])],
					busy: true,
				};
			},
		},
		{
			// One more chapter. One more. One…
			length: 108,
			when: "night",
			play: (at, { frame }: Stage) => {
				const nod = at > 40 && at < 76;
				const gone = at >= 76;
				const flame = frame % 6 < 3 ? ["..Y.", ".YE.", ".YY."] : [".Y..", ".EY.", ".YY."];
				return {
					pose: gone ? "sit" : "hold",
					held: gone
						? stamp(["CCCCCCCCCCCCCCCC", "CCCCCCCSSCCCCCCC", "CCCCCCCCCCCCCCCC", "CCCCCCCCCCCCCCCC", "VVVVVVVVVVVVVVVV"], 5, 4)
						: open(at % 26 < 6 ? 3 - Math.floor((at % 26) / 2) : 0),
					look: [Math.floor(at / 6) % 2 ? 1 : -1, 1],
					eyes: gone ? "closed" : nod ? (at % 18 < 11 ? "half" : "closed") : "open",
					mouth: gone ? "smile" : nod ? "flat" : "smile",
					sink: gone ? breathe(frame, 32) : nod && at % 18 >= 11 ? 1 : 0,
					props: [
						...CASE,
						...stamp([...flame, ".VV.", ".VV.", ".VV.", "SSSS"], LEFT + 7, BOARDS[0] - 7),
						...(gone && at % 20 < 12
							? [
									dots("N", [
										[25, -2 - Math.floor((at % 20) / 4)],
										[27, -4 - Math.floor((at % 20) / 4)],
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
