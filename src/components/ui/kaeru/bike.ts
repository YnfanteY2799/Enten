import { KAERU_COLS, dots, stamp, type Ink, type Layer } from "./sprites.ts";
import { AHEAD, flip, type SceneFrame } from "./acting.ts";
import { THEMES } from "./themes.ts";

import type { EntenPalette } from "@/utils/consts/palettes.ts";

/** The colours of his bike: the fairing, its shade, and the stripes. */
export type BikePaint = { main: Ink; shade: Ink; trim: Ink };
/** The side he comes from, as the way he is heading: 1 is from the left. */
export type Heading = -1 | 1;
export type Bike = { layers: ReadonlyArray<Layer> /** In front of him: he is on it. */; over: boolean };

/** The Amagaeru (雨蛙, tree frog): high tail, sharp nose, two round lamps for eyes, and a lily pad on its side. m, s and t are the paint. */
const BODY = [
	"........................AAA..........",
	".mm....................AAAAmm........",
	"tmmmm............mmmm.AAAAmmmEE......",
	"ttmmmmm........mmmmmmmAAAmmmEYYE.....",
	"..tmmmmmKKKKKKmmmmmmmmmmmmmmEYYEmm...",
	"....ssmmmKKKKmmmmmmmmmmmmmmmmEEmmmmm.",
	".......sssKmmmmmmGGGmmmttttttttmmmss.",
	"..........KmmmmmGGTGttttmmmmmmss.....",
	"..........KsmmmmmGGmmmmmmmmss.KK.....",
	"......UUUUUKssmmmmmmmmmsss....KK.....",
	".....UUUUU.KKssmmmmmsssKK......KK....",
	"...........KKKKsssssKKKK.......KK....",
	".....KKKKKKKKKKKKKKKKK..........KK...",
];
const WHEELS = [
	["..KKKK..", ".KKUUKK.", "KKU..UKK", "KU.KK.UK", "KU.KK.UK", "KKU..UKK", ".KKUUKK.", "..KKKK.."],
	["..KKKK..", ".KK..KK.", "KK.UU.KK", "K.UKKU.K", "K.UKKU.K", "KK.UU.KK", ".KK..KK.", "..KKKK.."],
];
const WIDTH = BODY[0]?.length ?? 0;
const AXLES = [1, 28] as const;
/** The column of the saddle when it points right. */
const SADDLE = 14;
/** Rows off the ground that he sits at. */
export const SEAT = 6;

/** The bike with its saddle over column `x`. */
export function bikeAt(
	{ main, shade, trim }: BikePaint,
	x: number,
	{ heading = 1, turn = 0, up = 0 }: { heading?: Heading; turn?: number; up?: number } = {},
): Array<Layer> {
	const painted = BODY.map((row) => row.replace(/m/g, main).replace(/s/g, shade).replace(/t/g, trim));
	const left = heading > 0 ? x - SADDLE : x - (WIDTH - 1 - SADDLE);
	const wheel = WHEELS[turn % 2] ?? [];
	return [
		...stamp(heading > 0 ? painted : flip(painted), left, 5 - up),
		...AXLES.flatMap((axle) => stamp(wheel, left + (heading > 0 ? axle : WIDTH - axle - 8), 13)),
	];
}

/** Columns from his place to the saddle of the parked bike. Coming from the right there is less room, so it stands closer. */
const spot = (heading: Heading): number => (heading > 0 ? -20 : 15);
const MIDDLE = KAERU_COLS / 2;

/** The bike behind him, its nose turned to the outside. An act that uses the bike keeps its own. */
export function withBike(frame: SceneFrame, palette: EntenPalette, heading: Heading): SceneFrame {
	const paint = THEMES[palette].bike;
	return !paint || frame.bike ? frame : { ...frame, bike: { layers: bikeAt(paint, MIDDLE + spot(heading), { heading: heading > 0 ? -1 : 1 }), over: false } };
}

const LEAP = [0, 4, 6, 6, 4, 0];
const JUMP_AT = 3;
/** Frames from the brake to both feet on the ground, and from the ground to the saddle. */
export const DISMOUNT = JUMP_AT + LEAP.length + 1;
export const MOUNT = LEAP.length;

/** On the bike or on his way from or to it. `step` counts frames from the start of the phase. */
export function bikeFrame(
	frame: SceneFrame,
	palette: EntenPalette,
	phase: "ride" | "dismount" | "mount" | "leave",
	step: number,
	heading: Heading,
): SceneFrame {
	const paint = THEMES[palette].bike;
	if (!paint) return frame;
	const saddle = spot(heading);
	const going = phase === "leave" ? 1 : heading;
	const on: SceneFrame = {
		...frame,
		pose: "hold",
		eyes: "fierce",
		look: [going, 1],
		mouth: "smirk",
		sink: 0,
		sway: going,
		puffed: false,
		loose: 0,
		mirror: false,
		behind: [],
		held: [],
		props: [],
		shift: saddle,
		lift: SEAT + (step % 4 === 1 ? 1 : 0),
		bike: { layers: bikeAt(paint, MIDDLE + saddle, { heading: going, turn: step, up: step % 4 === 1 ? 1 : 0 }), over: true },
	};
	if (phase === "ride" || phase === "leave") return on;

	const leap = phase === "mount" ? step : step - JUMP_AT;
	if (leap < 0) {
		// The brake: the front goes down and dust comes up.
		const front = MIDDLE + saddle + heading * 18;
		return {
			...on,
			lift: SEAT,
			sway: heading,
			eyes: "squeezed",
			mouth: "grit",
			props: [
				dots(
					"N",
					[0, 1, 2, 3].map((index) => [front + heading * (index * 2 + step), 20 - ((index + step) % 3)] as const),
				),
			],
			bike: { layers: bikeAt(paint, MIDDLE + saddle, { heading }), over: true },
		};
	}
	const t = Math.min(1, (leap + 1) / LEAP.length);
	const toSaddle = phase === "mount" ? t : 1 - t;
	const landed = leap >= LEAP.length;
	return withBike(
		{
			...on,
			bike: undefined,
			pose: landed ? "sit" : "hop",
			shift: Math.round(saddle * toSaddle),
			lift: landed ? 0 : Math.round(SEAT * toSaddle) + (LEAP[leap] ?? 0),
			sink: landed ? 2 : 0,
			sway: 0,
			look: AHEAD,
			eyes: landed ? "happy" : "open",
			mouth: "laugh",
			props: landed
				? [
						dots("N", [
							[-1, 20],
							[26, 20],
							[-2, 19],
							[27, 19],
						]),
					]
				: [],
		},
		palette,
		heading,
	);
}
