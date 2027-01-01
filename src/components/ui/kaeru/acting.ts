import { dots, line, stamp, type Ink, type KaeruBody, type KaeruLook, type Layer, type Outfit, type Pixel, type Sword } from "./sprites.ts";
import { scatter } from "@/components/ui/dither/dither.ts";

import type { Cast, Rows } from "./casts.ts";
import type { Bike, BikePaint } from "./bike.ts";
import type { Timer } from "./timers.ts";

/** Frames per second of the clock that every act runs on. */
export const FPS = 8;

export type SceneFrame = KaeruBody & {
	/** Rows off the ground. */
	lift: number;
	/** Columns from his place, on his way from or to his bike. */
	shift?: number;
	bike?: Bike;
	/** The raised arm of `wave` is the other one. */
	mirror: boolean;
	/** Painted behind him. */
	behind: ReadonlyArray<Layer>;
	/** On his head, with row 0 at the top of his eyes, so it stays on in every pose. */
	worn: ReadonlyArray<Layer>;
	/** The palette's clothes. They stay on whatever he does. */
	outfit?: Outfit;
	/** His sword is in his hand, so the sheath at his hip is empty. */
	drawn?: boolean;
	/** Carried on his back, with row 0 at the top of his eyes. */
	slung: ReadonlyArray<Layer>;
	/** In front of him, and it moves with him. */
	held: ReadonlyArray<Layer>;
	/** What stands around him. It stays on the ground. */
	props: ReadonlyArray<Layer>;
	/** He is watching something, so the cursor does not get his eyes. */
	busy: boolean;
	/** Rows his hat is off his head, as he comes down from a hop. */
	loose: number;
};

/** What an act can know about the moment: the clock, his own seed, a dark page, and what the palette puts into his stories. */
export type Stage = {
	frame: number;
	seed: number;
	night: boolean;
	token: Rows;
	cast: Cast;
	timer: Timer;
	worn: ReadonlyArray<Layer>;
	paint?: BikePaint;
	sword?: Sword;
};

/** Something he does once, `length` frames long. `at` counts from its start. `when` keeps it to a light or a dark page. */
export type Act = { length: number; when?: "day" | "night"; play: (at: number, stage: Stage) => Partial<SceneFrame> };

export type Scene = {
	/** What he does between acts, and what stands around him all along. An act can replace any of it. */
	rest: (stage: Stage) => Partial<SceneFrame>;
	/** The first one opens the scene, and says what it is. The others follow in an order that changes from round to round. */
	acts: ReadonlyArray<Act>;
	/** The palette's own act does not fit here. */
	solo?: boolean;
};

export const AHEAD: KaeruLook = [0, 1];

const HOP = [0, 3, 6, 7, 6, 3];

/** Frame `at` of a hop: he crouches, flies, and lands in a crouch. Nothing outside of it. */
export function hopAt(at: number): Partial<SceneFrame> {
	if (at === 0 || at === HOP.length) return { sink: 2 };
	const lift = HOP[at] ?? 0;
	return lift > 0 ? { pose: "hop", lift, sink: 0 } : {};
}

/** Breathes out for the second half of `period` frames. */
export const breathe = (frame: number, period = 20): 0 | 1 => (frame % period >= period / 2 ? 1 : 0);

/** Rocks from side to side, one step every `pace` frames. */
export const rock = (at: number, pace = 3): Pick<SceneFrame, "sway" | "sink"> => ({
	sway: ([-1, 0, 1, 0] as const)[Math.floor(at / pace) % 4] ?? 0,
	sink: Math.floor(at / pace) % 2 ? 0 : 1,
});

/** Toward a point on his canvas. */
export const toward = ([x, y]: Pixel): KaeruLook => [Math.sign(Math.trunc((x - 13) / 6)), y < 2 ? -1 : 1];

/** From 0 at `from` to 1 at `to`. */
export const progress = (at: number, from: number, to: number): number => Math.min(1, Math.max(0, (at - from) / (to - from)));

/** The point `t` of the way along a line. */
export const between = ([x0, y0]: Pixel, [x1, y1]: Pixel, t: number): Pixel => [Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t)];

const NOTES = [
	["CCC", "C.C", "CC."],
	[".CC", ".C.", "CC."],
];

/** Notes that climb from a point, one after the other. */
export function notes([x, y]: Pixel, at: number, side: -1 | 1 = -1): Array<Layer> {
	return [0, 10, 20].flatMap((late, index) => {
		const age = (at - late) % 30;
		return at < late || age > 22 ? [] : stamp(NOTES[index % 2] ?? [], Math.round(x + side * age * 0.35 + Math.sin(age * 0.6)), y - Math.floor(age / 2));
	});
}

const BUTTERFLY = [
	["CC.CC", "CSOSC", ".COC.", "CC.CC"],
	[".C.C.", ".COC.", ".COC.", ".C.C."],
];

export const butterfly = ([x, y]: Pixel, frame: number, resting = false): Array<Layer> =>
	stamp(BUTTERFLY[Math.floor(frame / (resting ? 5 : 1)) % 2] ?? [], x - 2, y - 2);

/** Nothing falls through the floor: the text starts right under it. */
export const aboveGround = ([, y]: Pixel): boolean => Math.round(y) <= 20;

/** Thrown up and out from a point, then gone after about a second. */
export function burst(ink: Ink, [x, y]: Pixel, age: number, seed: number, count = 7): Array<Layer> {
	if (age < 0 || age > 8) return [];
	return [
		dots(
			ink,
			Array.from({ length: count }, (_, index): Pixel => {
				const side = scatter(seed + index * 3) * 2 - 1;
				return [x + side * age * 1.5, y - (2.2 + scatter(seed + index * 7) * 1.4) * age * 0.8 + age * age * 0.28];
			}).filter(aboveGround),
		),
	];
}

export const flip = (rows: Rows): Array<string> => rows.map((row) => [...row].reverse().join(""));

/** Every ink of a drawing but one, changed to another. */
export const recolour = (rows: Rows, ink: Ink, keep = "."): Array<string> =>
	rows.map((row) => row.replace(/[A-Z]/g, (old) => (keep.includes(old) ? old : ink)));

/** The ink a drawing has most of, greens and wood aside: what colour a flower is. */
export function mainInk(rows: Rows): Ink {
	const cells = [...rows.join("")].filter((cell) => !".GWDOE".includes(cell));
	const count = (ink: string): number => cells.filter((cell) => cell === ink).length;
	return cells.reduce((best, cell) => (count(cell) > count(best) ? cell : best), cells[0] ?? "C") as Ink;
}

const widthOf = (rows: Rows): number => rows[0]?.length ?? 0;

/** A drawing with its middle column at `x` and its last row on `bottom`. */
export const standing = (rows: Rows, x: number, bottom = 20): Array<Layer> =>
	stamp(rows, Math.round(x - widthOf(rows) / 2), Math.round(bottom) - rows.length + 1);

/** A drawing with its middle on a point. */
export const floating = (rows: Rows, [x, y]: Pixel): Array<Layer> => stamp(rows, Math.round(x - widthOf(rows) / 2), Math.round(y - rows.length / 2));

/** A drawing on his head like a hat. */
export const onHead = (rows: Rows, down = 0): Array<Layer> => standing(rows, 13, 3 + down);

/** One of a drawing's pictures, each shown for `pace` frames. */
export const picture = (film: ReadonlyArray<Rows>, at: number, pace = 3): Rows => film[Math.floor(at / pace) % film.length] ?? [];

/** Glints around a point, a few at a time. */
export function glints([x, y]: Pixel, at: number, reach = 7, ink: Ink = "Y"): Array<Layer> {
	return [0, 1, 2, 3, 4].flatMap((index) => {
		const angle = index * 1.256 + 0.5;
		const age = (at + index * 5) % 12;
		if (age > 6) return [];
		const point: Pixel = [x + reach * Math.cos(angle), y + reach * 0.8 * Math.sin(angle)];
		if (point[1] > 19) return [];
		return age < 2 || age > 4 ? [dots(ink, [point])] : stamp([`.${ink}.`, ink.repeat(3), `.${ink}.`], Math.round(point[0]) - 1, Math.round(point[1]) - 1);
	});
}

/** Rising smoke or steam from a point. */
export const wisps = ([x, y]: Pixel, at: number, count = 3, ink: Ink = "N"): Array<Layer> => [
	dots(
		ink,
		Array.from({ length: count * 2 }, (_, index): Pixel => {
			const age = (at + index * (18 / count / 2)) % 18;
			return [x + 1.6 * Math.sin(age * 0.5 + index), y - age * 0.7];
		}),
	),
];

/** Speed lines or rays: straight, from one ring around a point to the next. */
export const rays = ([x, y]: Pixel, from: number, to: number, ink: Ink = "Y", count = 8): Array<Layer> =>
	Array.from({ length: count }, (_, index) => index).flatMap((index) => {
		const angle = (index / count) * Math.PI * 2 + 0.2;
		const at = (reach: number): Pixel => [Math.round(x + reach * Math.cos(angle)), Math.round(y + reach * 0.85 * Math.sin(angle))];
		return aboveGround(at(to)) ? [line(ink, at(from), at(to))] : [];
	});

/** A cone of light, one pixel in four, from half as wide as `top` to `bottom`. */
export function beam(x: number, [from, top]: Pixel, [to, bottom]: Pixel, ink: Ink = "Y"): Layer {
	const lit: Array<Pixel> = [];
	for (let y = from; y <= to; y += 1) {
		const half = top + ((bottom - top) * (y - from)) / Math.max(1, to - from);
		for (let column = Math.ceil(x - half); column <= x + half; column += 1) if ((column + y * 2) % 4 === 0) lit.push([column, y]);
	}
	return dots(ink, lit);
}

/** Comes up from 0 to `most`, stays, and goes down again before `length`. */
export const rise = (at: number, length: number, most: number, pace = 1): number =>
	Math.max(0, Math.min(most, Math.floor(at / pace), Math.floor((length - at) / pace)));

const STARS: ReadonlyArray<Pixel> = [
	[-12, -8],
	[4, -13],
	[34, -10],
	[-6, -2],
	[22, -9],
	[43, -3],
	[-15, 3],
];
/** The first `count` stars of his sky. They twinkle in turn. */
export const stars = (at: number, count: number): Array<Layer> =>
	STARS.slice(0, Math.max(0, count)).flatMap(([x, y], index) =>
		(at + index * 7) % 26 < 3 ? stamp([".Y.", "YEY", ".Y."], x - 1, y - 1) : [dots("Y", [[x, y]])],
	);

/** The sun: up on his left for as long as the act lasts. */
export function sun(at: number, length: number): Array<Layer> {
	const y = 1 - rise(at, length, 12);
	const long = at % 12 < 6;
	return [
		...stamp(["..SSSS..", ".SYYYYS.", "SYYYYYYS", "SYYYYYYS", "SYYYYYYS", "SYYYYYYS", ".SYYYYS.", "..SSSS.."], -16, y),
		...rays([-12.5, y + 3.5], 6, long ? 8 : 7, "S", 8),
	];
}
