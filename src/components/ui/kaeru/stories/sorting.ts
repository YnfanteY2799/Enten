import { AHEAD, between, burst, glints, hopAt, notes, progress, wisps, type Scene, type SceneFrame, type Stage } from "../acting.ts";
import { line, stamp, type Ink, type Layer, type Pixel } from "../sprites.ts";

/** What people drop: a tape, a book, a reel. */
const TAPE = ["KKKKKKK", "KVVKVVK", "KVVKVVK", "KNNNNNK", "KKKKKKK"];
const BOOK = ["CCCCC", "CSSSV", "CCCCV", "CCCCV", "UUUUU"];
const REEL = [".NNN.", "NVNVN", "NNVNN", "NVNVN", ".NNN."];
const THINGS = [TAPE, BOOK, REEL] as const;

/** The heap on his left, from the floor up. The last one is taken first. */
const HEAP: ReadonlyArray<{ rows: ReadonlyArray<string>; at: Pixel }> = [
	{ rows: BOOK, at: [-9, 16] },
	{ rows: TAPE, at: [-17, 16] },
	{ rows: REEL, at: [-23, 16] },
	{ rows: TAPE, at: [-13, 11] },
	{ rows: BOOK, at: [-19, 11] },
	{ rows: REEL, at: [-15, 6] },
];
const heap = (left = HEAP.length): Array<Layer> => HEAP.slice(0, left).flatMap(({ rows, at }) => stamp(rows, ...at));

/** The two boxes on his right: one for what is watched, one for what is read. */
const BOXES = [29, 41] as const;
const MARKS = [
	["VV...", "VVVV.", "VV..."],
	["VV.VV", "VV.VV", "VV.VV"],
] as const;
const FRONT = ["DDDDDDDDDDD", "DWWWWWWWWWD", "DWWWWWWWWWD", "DWWWWWWWWWD", "DWWWWWWWWWD", "DWWWWWWWWWD", "DDDDDDDDDDD"];

/** `full` things stick out of each box. A box that just got one gives a little. */
function boxes(full: readonly [number, number] = [0, 0], hit = -1): Array<Layer> {
	return BOXES.flatMap((x, index) => {
		const down = hit === index ? 1 : 0;
		const inside = Math.min(2, full[index] ?? 0);
		return [
			...(inside > 0 ? stamp(index === 0 ? ["KKKK", "KVVK", "KVVK"] : ["CCCC", "CSSV", "CCCV"], x + 1, 12 + down) : []),
			...(inside > 1 ? stamp(index === 0 ? [".NNN", "NVNV", "NNVN"] : ["TTTT", "TVVV", "TTTV"], x + 6, 11 + down) : []),
			...stamp(FRONT.slice(down), x, 14 + down),
			...stamp(MARKS[index] ?? [], x + 3, 16),
		];
	});
}

/** On its way from his hands into a box. */
function thrown(rows: ReadonlyArray<string>, from: Pixel, to: Pixel, t: number, high = 12): Array<Layer> {
	const [x, y] = between(from, to, t);
	return stamp(rows, x, y - Math.round(high * Math.sin(t * Math.PI)));
}

const LAMP = [".KK.", "K..K", "KKKK", "KYYK", "KYYK", "KKKK"];

/** One after the other, from the heap into the box it belongs in. */
function sort(at: number): Partial<SceneFrame> {
	const turn = Math.min(3, Math.floor(at / 26));
	const beat = at - turn * 26;
	const box = turn % 2;
	const thing = turn === 0 ? REEL : turn === 1 ? BOOK : turn === 2 ? TAPE : BOOK;
	const flying = progress(beat, 15, 22);
	const full = (index: 0 | 1): number => Math.floor((turn + (beat >= 22 ? 1 : 0) + (index === 0 ? 1 : 0)) / 2);
	const reaching = beat < 8;
	return {
		pose: reaching ? "wave" : beat < 15 ? "hold" : "wave",
		mirror: reaching,
		look: reaching ? [-1, 0] : beat < 15 ? [0, 1] : [1, beat < 20 ? -1 : 1],
		eyes: beat >= 22 ? "happy" : "open",
		mouth: reaching ? "flat" : beat < 15 ? "wavy" : "smile",
		sway: reaching ? -1 : beat > 15 && beat < 20 ? 1 : 0,
		sink: beat === 14 ? 2 : 0,
		held: !reaching && beat < 15 ? stamp(thing, 10, 14) : [],
		props: [
			...heap(HEAP.length - turn - (beat >= 6 ? 1 : 0)),
			...(flying > 0 && flying < 1 ? thrown(thing, [14, 6], [(BOXES[box] ?? 29) + 3, 9], flying) : []),
			...boxes([full(0), full(1)], beat >= 22 && beat < 24 ? box : -1),
			...(beat >= 22 ? glints([(BOXES[box] ?? 29) + 5, 9], at, 7) : []),
		],
		busy: true,
	};
}

export const sorting: Scene = {
	rest: () => ({ props: [...heap(), ...boxes()], look: [-1, 1] }),
	acts: [
		{ length: 104, play: sort },
		{
			// And what is this? Nobody knows. It waits behind him.
			length: 88,
			play: (at) => {
				const over = at >= 58;
				const gone = progress(at, 58, 68);
				const odd = ["..YY..", ".YNNY.", "YNCCNY", ".YNNY.", "..YY.."];
				const side = Math.floor(at / 12) % 2 === 0 ? -1 : 1;
				return {
					pose: over ? "sit" : "hold",
					look: at < 40 ? [0, 1] : over ? AHEAD : [side, 0],
					eyes: over ? (at < 72 ? "closed" : "half") : at < 40 ? "open" : "wide",
					mouth: over ? "smirk" : at < 40 ? "flat" : "wavy",
					sway: over ? 0 : at < 40 ? side : 0,
					held: over ? [] : stamp(odd, 10, 14 - (at % 24 < 12 ? 0 : 1)),
					behind: over && gone < 1 ? thrown(odd, [10, 4], [-5, 5], gone, 14) : [],
					props: [
						...heap(),
						...(gone >= 1 ? stamp(odd, -5, 5 + Math.min(11, (at - 68) * 2)) : []),
						...boxes([1, 1]),
						...(at > 14 && !over ? stamp(["YYY.", "...Y", "..Y.", "....", "..Y."], 11 + side, -11) : []),
					],
					busy: true,
				};
			},
		},
		{
			// He does not even have to look.
			length: 100,
			when: "day",
			play: (at) => {
				const turn = Math.min(2, Math.floor(at / 20));
				const beat = at - turn * 20;
				const thing = THINGS[turn] ?? TAPE;
				const showing = at < 60;
				const bump = at - 58;
				const t = progress(beat, 6, 15);
				// The third one does not come down where the others did.
				const to: Pixel = turn === 2 ? [10, -7] : [(BOXES[turn] ?? 29) + 3, 9];
				return {
					...(bump >= 0 && bump <= 6 ? hopAt(bump) : {}),
					...(bump < 0 ? { pose: "back" as const, sink: beat < 6 ? (2 as const) : (0 as const) } : {}),
					look: bump > 20 ? AHEAD : [0, -1],
					eyes: bump < 14 ? "squeezed" : bump < 26 ? "crossed" : "half",
					mouth: bump < 14 ? "grit" : "flat",
					props: [
						...heap(HEAP.length - turn - 1),
						...boxes([at >= 15 ? 1 : 0, at >= 35 ? 1 : 0], at >= 15 && at < 17 ? 0 : at >= 35 && at < 37 ? 1 : -1),
						...(showing && t > 0 && t < 1 ? thrown(thing, [10, 2], to, t, 16) : []),
						...(bump >= 0 ? thrown(thing, [10, -7], [-6, 16], progress(bump, 0, 9), 5) : []),
						...(bump >= 0 && bump < 8 ? burst("Y", [13, -4], bump, 3, 6) : []),
						...(bump > 26 && at % 6 < 3 ? wisps([13, -6], at, 2) : []),
					],
					busy: true,
				};
			},
		},
		{
			// The heap comes down, on him. He is fine.
			length: 96,
			play: (at) => {
				const fall = progress(at, 14, 22);
				const under = at >= 22 && at < 62;
				const out = at - 62;
				const pile: ReadonlyArray<{ rows: ReadonlyArray<string>; to: Pixel }> = [
					{ rows: BOOK, to: [1, 16] },
					{ rows: TAPE, to: [8, 15] },
					{ rows: REEL, to: [18, 16] },
					{ rows: TAPE, to: [3, 11] },
					{ rows: BOOK, to: [13, 11] },
					{ rows: REEL, to: [10, 6] },
				];
				return {
					...(out >= 0 && out <= 6 ? hopAt(out) : {}),
					...(out > 6 ? { pose: "cheer" as const, beat: at % 4 < 2 ? (1 as const) : (0 as const) } : {}),
					look: at < 14 ? [1, 1] : at < 22 ? [-1, -1] : [at % 24 < 12 ? -1 : 1, 0],
					eyes: at < 14 ? "happy" : at < 22 ? "wide" : under ? (at % 14 < 2 ? "closed" : "open") : "happy",
					mouth: at < 14 ? "smile" : at < 22 ? "open" : under ? "flat" : "laugh",
					sink: under ? 2 : 0,
					props: [
						...boxes([1, 2]),
						...(out < 0
							? HEAP.flatMap(({ rows, at: from }, index) => {
									const place = pile[index];
									const shiver = under && at % 16 < 2 && index > 2 ? 1 : 0;
									return stamp(rows, ...between(from, [(place?.to[0] ?? 0) + shiver, place?.to[1] ?? 16], fall));
								})
							: HEAP.flatMap(({ rows, at: to }, index) => thrown(rows, pile[index]?.to ?? [10, 10], to, progress(out, 0, 8 + index), 8))),
						...(out >= 0 && out < 6 ? burst("N", [13, 14], out, 5, 8) : []),
					],
					busy: true,
				};
			},
		},
		{
			// Late. One more, and one more. And then the lamp is the only one awake.
			length: 116,
			when: "night",
			play: (at, { frame }: Stage) => {
				const nod = at < 60;
				const down = at - 60;
				const woken = down >= 34;
				const bright: Ink = frame % 11 === 0 ? "N" : "Y";
				return {
					...(woken && down - 34 <= 6 ? hopAt(down - 34) : {}),
					...(woken ? {} : { pose: nod ? ("hold" as const) : ("sit" as const) }),
					look: woken ? [-1, 1] : [0, 1],
					eyes: woken ? "wide" : nod ? (at % 20 < 11 ? "half" : "closed") : "closed",
					mouth: woken ? "open" : nod ? (at > 30 && at < 42 ? "yawn" : "flat") : "smile",
					sink: nod ? (at % 20 < 11 ? 0 : 1) : 2,
					sway: !nod && !woken ? -1 : 0,
					held: nod ? stamp(BOOK, 10, 14) : [],
					props: [
						...heap(4),
						...stamp(LAMP, -18, 5),
						line(bright, [-14, 9], [-11, 10]),
						...boxes([2, 1]),
						...(nod ? [] : stamp(down < 5 ? BOOK : ["CCCCCC", "CSSVVV", "UUUUUU"], 11, down < 5 ? 14 + down : 18)),
						...(!nod && !woken ? notes([4, -2], at, -1) : []),
					],
					busy: true,
				};
			},
		},
	],
};
