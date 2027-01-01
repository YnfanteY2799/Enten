import { AHEAD, breathe, burst, glints, rays, type Scene, type SceneFrame, type Stage } from "../acting.ts";
import { dots, stamp, type Layer, type Pixel } from "../sprites.ts";

/** The counter in front of him, and the belt on it that the plates ride on. */
const LEFT = -16;
const WIDTH = 58;
const BELT = 16;
const BOARDS = ["W".repeat(WIDTH), "D".repeat(WIDTH), `${"W".repeat(18)}D`.repeat(4).slice(0, WIDTH), `${"W".repeat(18)}D`.repeat(4).slice(0, WIDTH)];

/** What is on the plates: salmon, egg, a roll, and something green. */
const DISHES = [
	[".SSSSS.", "SVSVSVS", "VVVVVVV"],
	[".YYYYY.", "YYKKKYY", "VVKKKVV"],
	["KKK.KKK", "KTK.KGK", "KKK.KKK"],
	["..GGG..", ".GGGGG.", "GGGGGGG"],
];
const PLATE = ["CCCCCCCCC", ".VVVVVVV."];
/** From one plate to the next, and all the way around. */
const GAP = 16;
const ROUND = GAP * DISHES.length;
/** A plate takes this long to be where the next one was. */
const STEP = GAP * 2;
/** How far a plate has come when it is right in front of him. */
const HERE = 29 + 3;

/** What of a drawing is over the counter. */
const shown = (rows: ReadonlyArray<string>, x: number, y: number): Array<Layer> =>
	stamp(
		rows.map((row) => [...row].map((cell, column) => (x + column < LEFT || x + column >= LEFT + WIDTH ? "." : cell)).join("")),
		x,
		y,
	);

const wayOf = (index: number, frame: number): number => (Math.floor(frame / 2) + index * GAP) % ROUND;

/** The belt at a moment of the clock, so it runs on from one act to the next. `taken`: that plate is empty from there to the end of the counter. */
function counter(frame: number, taken = -1): Array<Layer> {
	const notches = Array.from({ length: WIDTH }, (_, column) => ((column - Math.floor(frame / 2)) % 6 === 0 ? "K" : "U")).join("");
	return [
		...stamp(BOARDS, LEFT, BELT + 1),
		...stamp([notches], LEFT, BELT),
		...DISHES.flatMap((dish, index) => {
			const way = wayOf(index, frame);
			const x = way - 23;
			return [...shown(PLATE, x, BELT - 2), ...(index === taken && way >= HERE ? [] : shown(dish, x + 1, BELT - 5))];
		}),
	];
}

/** Where the plate is that he looks at: the one that comes next, then it goes by. */
function nearest(frame: number): number {
	const ways = DISHES.map((_, index) => wayOf(index, frame) - HERE);
	return ways.reduce((best, way) => (Math.abs(way) < Math.abs(best) ? way : best), ROUND);
}

const follow = (frame: number): Partial<SceneFrame> => ({ look: [Math.sign(Math.trunc(nearest(frame) / 3)), 1] });

/** Small hearts that rise beside his head, one after the other. */
const hearts = (at: number): Array<Layer> =>
	[0, 8, 16].flatMap((late, index) => {
		const age = at - late;
		const [x, y]: Pixel = index === 1 ? [-5, 6] : [27 + index, 7];
		return age < 0 || age > 18 ? [] : stamp(["T.T", "TTT", ".T."], Math.round(x + Math.sin(age * 0.5)), y - Math.floor(age / 2));
	});

/** He waits for the next plate, takes what is on it and eats it. `hot`: it was the green one. */
function taste(at: number, { frame }: Stage, hot: boolean): Partial<SceneFrame> {
	const start = frame - at;
	// The green one is the last of the four. The others are as good as each other.
	const stops = Array.from({ length: DISHES.length + 1 }, (_, turn) => (Math.ceil((start + 10) / STEP) + turn) * STEP);
	const dishAt = (stop: number): number => DISHES.findIndex((_, index) => wayOf(index, stop) === HERE);
	const stop = stops.find((one) => (dishAt(one) === DISHES.length - 1) === hot) ?? start;
	const dish = dishAt(stop);
	const since = frame - stop;
	const props = counter(frame, dish);
	if (since < 0) return { ...follow(frame), eyes: since > -14 ? "wide" : "open", mouth: since > -14 ? "blep" : "smile", props, busy: true };
	if (since < 5) return { look: [0, 1], eyes: "happy", mouth: "open", sink: 1, props: [...props, ...stamp(DISHES[dish] ?? [], 10, 11 - since)], busy: true };
	const chewing = since < 24;
	if (chewing) return { look: AHEAD, eyes: "closed", mouth: since % 4 < 2 ? "flat" : "wavy", puffed: true, sink: since % 4 < 2 ? 0 : 1, props, busy: true };
	if (!hot) {
		return {
			look: AHEAD,
			eyes: "happy",
			mouth: since < 50 ? "laugh" : "blep",
			sway: ([-1, 0, 1, 0] as const)[Math.floor(since / 4) % 4] ?? 0,
			props: [...props, ...hearts(since - 24)],
			busy: true,
		};
	}
	return {
		look: AHEAD,
		eyes: since < 32 ? "wide" : "squeezed",
		mouth: since < 32 ? "flat" : "open",
		sway: since < 32 ? 0 : since % 2 ? 1 : -1,
		props: [
			...props,
			...(since < 32 ? [] : rays([13, 1], 15, 15 + (since % 4), "S", 9)),
			...burst("A", [13, 2], since - 32, 5),
			...burst("A", [13, 2], since - 44, 9),
		],
		busy: true,
	};
}

/** Kaeru at the counter of a place where the plates come by on a belt. He has to try a few before anyone knows what he likes. */
export const tasting: Scene = {
	rest: ({ frame }) => ({ ...follow(frame), props: counter(frame) }),
	acts: [
		{ length: 4 * STEP, play: (at, stage) => taste(at, stage, false) },
		{
			// Not that one. Not that one either.
			length: 3 * STEP,
			play: (_, { frame }) => {
				const near = Math.abs(nearest(frame)) < 4;
				return {
					...follow(frame),
					eyes: near ? "half" : "open",
					mouth: near ? "sad" : "flat",
					sway: near ? (Math.floor(frame / 2) % 2 ? 1 : -1) : 0,
					props: counter(frame),
					busy: true,
				};
			},
		},
		{ length: 7 * STEP, when: "day", play: (at, stage) => taste(at, stage, true) },
		{
			// It is late, and the plates go around without him.
			length: 80,
			when: "night",
			play: (at, { frame }) => ({
				eyes: at < 12 ? "half" : "closed",
				mouth: at < 12 ? "yawn" : "flat",
				sink: breathe(at, 24) ? 2 : 1,
				props: [
					...counter(frame),
					...(at > 16 ? [dots("N", [[28 + Math.round(Math.sin(at / 4)), 4 - (Math.floor(at / 3) % 8)]])] : []),
					...(at > 60 ? glints([30, 2], at, 4, "N") : []),
				],
				busy: true,
			}),
		},
	],
};
