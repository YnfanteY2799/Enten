import { AHEAD, FPS, breathe, notes, rays, type Act, type Scene, type SceneFrame, type Stage } from "./acting.ts";
import { KAERU_COLS, dots, line, stamp, type Ink, type Layer, type KaeruLook } from "./sprites.ts";
import { scatter } from "@/components/ui/dither/dither.ts";
import { unboxing } from "./stories/unboxing.ts";
import { shelving } from "./stories/shelving.ts";
import { seeking } from "./stories/seeking.ts";
import { sorting } from "./stories/sorting.ts";
import { posting } from "./stories/posting.ts";
import { tasting } from "./stories/tasting.ts";
import { tearing } from "./stories/tearing.ts";
import { guarding } from "./stories/guarding.ts";
import { planting } from "./stories/planting.ts";
import { fishing } from "./stories/fishing.ts";
import { hunting } from "./stories/hunting.ts";
import { waiting } from "./stories/waiting.ts";
import { asleep } from "./stories/asleep.ts";
import { planes } from "./stories/planes.ts";
import { dizzy } from "./stories/dizzy.ts";
import { idle } from "./stories/idle.ts";
import { TIMERS } from "./timers.ts";
import { THEMES } from "./themes.ts";
import { CASTS } from "./casts.ts";

import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Flight } from "./useFlight.ts";

/**
 * What Kaeru is up to. The place is the same in every palette; what turns up in it and how it ends is the palette's (`casts.ts`).
 *
 * idle: says hello and passes the time. hunting: something small in the air. fishing: a bite, and what is it? waiting: a timer runs.
 * asleep: nightcap and dreams. planting: grows a flower. unboxing: a box with something in it. planes: something in the sky.
 * guarding: a hat and a pole. dizzy: flat on the floor. shelving: books, and an empty bookcase. seeking: a card index and a magnifying glass.
 * sorting: a heap of tapes and books, and two boxes. posting: a mailbox, and nobody has written. tearing: a calendar he tears the days off.
 * tasting: plates that come by on a belt, and he tries them.
 */
export type KaeruScene =
	| "idle"
	| "hunting"
	| "fishing"
	| "waiting"
	| "asleep"
	| "planting"
	| "unboxing"
	| "planes"
	| "guarding"
	| "dizzy"
	| "shelving"
	| "seeking"
	| "sorting"
	| "posting"
	| "tearing"
	| "tasting";

/** One blink every 22 frames, never on the beat, now and then a double one. */
function blinks({ frame, seed }: Stage): boolean {
	const turn = Math.floor(frame / 22);
	const since = (frame % 22) - Math.floor(scatter(turn + seed) * 18);
	return since === 0 || (since === 2 && scatter(turn + seed + 31) < 0.3);
}

/** A new place to look every 14 frames, ahead about half of the time. */
function glance({ frame, seed }: Stage): KaeruLook {
	const pick = scatter(Math.floor(frame / 14) + seed + 7);
	if (pick < 0.2) return [-1, 1];
	if (pick < 0.4) return [1, 1];
	return pick < 0.5 ? [0, -1] : AHEAD;
}

const base = (stage: Stage): SceneFrame => ({
	pose: "sit",
	eyes: blinks(stage) ? "closed" : "calm",
	look: glance(stage),
	mouth: "smile",
	sink: breathe(stage.frame),
	sway: 0,
	puffed: false,
	beat: 0,
	lift: 0,
	mirror: false,
	behind: [],
	worn: stage.worn,
	slung: [],
	held: [],
	props: [],
	busy: false,
	loose: 0,
});

const SCENES: Record<KaeruScene, Scene> = {
	idle,
	hunting,
	fishing,
	waiting,
	asleep,
	planting,
	unboxing,
	planes,
	guarding,
	dizzy,
	shelving,
	seeking,
	sorting,
	posting,
	tearing,
	tasting,
};

/** The frame each scene opens on, and the only one shown with reduced motion: it has to say what the scene is. */
export const FIRST_FRAME: Record<KaeruScene, number> = {
	idle: 0,
	hunting: 20,
	fishing: 6,
	waiting: 10,
	asleep: 14,
	planting: 0,
	unboxing: 0,
	planes: 14,
	guarding: 14,
	dizzy: 2,
	shelving: 66,
	seeking: 8,
	sorting: 12,
	posting: 10,
	tearing: 18,
	tasting: 20,
};

/** He takes a breath of this many frames between two acts. */
const PAUSE = 12;
/** The clock starts over after two hours, so finding the act never takes long. */
const LOOP = 2 * 60 * 60 * FPS;

/**
 * The act he is in. The first round goes in order: the scene's own opening, then the palette's special. Later rounds are shuffled, and the
 * special comes twice in each. No act comes twice in a row.
 */
function actAt(acts: ReadonlyArray<Act>, special: Act | null, frame: number, seed: number): { act: Act; at: number } | null {
	let start = 0;
	let last: Act | undefined;
	for (let round = 0; ; round += 1) {
		const order =
			round === 0
				? [...acts]
				: acts
						.map((act, index) => ({ act, rank: scatter(seed + round * 13 + index * 5) }))
						.sort((a, b) => a.rank - b.rank)
						.map(({ act }) => act);
		if (order.length > 1 && order[0] === last) order.push(...order.splice(0, 1));
		if (special) {
			order.splice(Math.ceil((order.length + 1) / 2), 0, special);
			order.splice(1, 0, special);
		}
		for (const act of order) {
			if (frame < start + act.length) return { act, at: frame - start };
			start += act.length + PAUSE;
			if (frame < start) return null;
			last = act;
		}
	}
}

type Moment = { frame: number; seed: number; night: boolean; palette: EntenPalette };

/** The scene and the act together, before the finishing touches. */
function compose(scene: KaeruScene, { frame, seed, night, palette }: Moment): SceneFrame {
	const { rest, acts, solo } = SCENES[scene];
	const theme = THEMES[palette];
	const stage: Stage = {
		frame: frame % LOOP,
		seed,
		night,
		token: theme.token,
		cast: CASTS[palette],
		timer: TIMERS[palette],
		worn: theme.wear,
		paint: theme.bike,
		sword: theme.outfit?.sword,
	};
	const special = night ? theme.night : theme.day;
	const resting: SceneFrame = { ...base(stage), outfit: theme.outfit, slung: theme.slung ?? [], ...rest(stage) };
	const playing = actAt(
		// Right after the scene's opening, so the first round has it early.
		[...acts.slice(0, 1), ...(theme.always && !solo ? [theme.always] : []), ...acts.slice(1)].filter(({ when }) => !when || when === (night ? "night" : "day")),
		solo ? null : special,
		stage.frame,
		seed,
	);
	const acting = playing?.act.play(playing.at, stage) ?? {};
	const guest = playing !== null && (playing.act === special || playing.act === theme.always);
	return {
		...resting,
		...acting,
		// Something to watch opens his eyes all the way.
		eyes: acting.eyes ?? (acting.busy && resting.eyes === "calm" ? "open" : resting.eyes),
		// The special plays next to the scene's things, and it takes his hat only when that hat is the palette's too.
		...(guest
			? {
					worn: resting.worn === theme.wear || (acting.worn?.length ?? 0) > 0 ? (acting.worn ?? resting.worn) : resting.worn,
					props: [...resting.props, ...(acting.props ?? [])],
					behind: [...resting.behind, ...(acting.behind ?? [])],
				}
			: {}),
	};
}

/** Frames that the lights of his suit stay in the air, and the columns they fall behind in each. */
const GLOW = 9;
const GLOW_STEP = 4;

/** The lights of his suit, like a photo that took too long: the line of his hop, drawn out to his left. */
function hopTrail([outer, inner]: readonly [Ink, Ink], past: ReadonlyArray<SceneFrame>): Array<Layer> {
	const height = (index: number): number => (past[index]?.pose === "hop" ? (past[index]?.lift ?? 0) : 0);
	return past.slice(1).flatMap((_, index) => {
		const [now, before] = [height(index), height(index + 1)];
		if (now === 0 && before === 0) return [];
		const from = 2 - index * GLOW_STEP;
		const ribbon = (ink: Ink, y: number): Layer => line(ink, [from, y - now], [from - GLOW_STEP, y - before]);
		return index > GLOW - 4 ? [ribbon(outer, 17)] : [ribbon(outer, 17), ribbon(inner, 18)];
	});
}

/** The same lights when he covers ground. `heading` is where he is going, so they are on the other side. */
function dashTrail([outer, inner]: readonly [Ink, Ink], heading: -1 | 1): Array<Layer> {
	const behind = (ink: Ink, y: number, from: number, to: number): Layer =>
		heading > 0 ? line(ink, [3 - from, y], [3 - to, y]) : line(ink, [22 + from, y], [22 + to, y]);
	return [behind(outer, 15, 0, 30), behind(inner, 16, 0, 20), behind(inner, 18, 2, 14), behind(outer, 15, 33, 35)];
}

/** Dust at both sides, `age` frames after he came down. */
const dust = (age: number): Array<Layer> => [
	dots(
		"N",
		age < 3
			? [
					[-1 - age * 2, 20],
					[26 + age * 2, 20],
					[-2 - age * 2, 19],
					[27 + age * 2, 19],
				]
			: [
					[-7, 18],
					[32, 18],
				],
	),
];

/**
 * One frame of a scene in a palette. The same moment always gives the same picture.
 *
 * What follows from how he just moved is added here, for every act at once: dust where he lands, a hat that comes down after him, and heavy
 * lids when he opens his eyes after a while.
 */
export function playScene(scene: KaeruScene, moment: Moment): SceneFrame {
	const now = compose(scene, moment);
	const theme = THEMES[moment.palette];
	const [first = now, second = now, third = now] = [1, 2, 3].map((back) =>
		moment.frame >= back ? compose(scene, { ...moment, frame: moment.frame - back }) : now,
	);
	const landed = now.lift > 0 ? 0 : first.lift > 0 ? 1 : second.lift > 0 ? 2 : third.lift > 0 ? 3 : 0;
	const trail = theme.lights
		? hopTrail(
				theme.lights,
				Array.from({ length: GLOW + 1 }, (_, back) => (moment.frame >= back ? compose(scene, { ...moment, frame: moment.frame - back }) : now)),
			)
		: [];
	const waking = (now.eyes === "open" || now.eyes === "calm") && first.eyes === "closed" && second.eyes === "closed" && third.eyes === "closed";
	return {
		...now,
		eyes: waking ? "half" : now.eyes,
		loose: now.lift > 0 && first.lift > now.lift && !(theme.fixed && now.worn === theme.wear) ? 1 : 0,
		behind: [...theme.drift(moment.frame % LOOP, moment.seed), ...now.behind, ...trail],
		props: landed > 0 ? [...now.props, ...dust(landed)] : now.props,
	};
}

/** What he says and does when he is poked, one after the other. */
const REACTIONS: ReadonlyArray<{ says: string; frame: Partial<SceneFrame>; shows?: "token" }> = [
	{ says: "ケロ!", frame: { puffed: true, eyes: "open", mouth: "smile" } },
	{ says: "ケロ♪", frame: { eyes: "happy", mouth: "laugh", sink: 1, props: notes([30, 6], 4, 1) } },
	{ says: "ゲコ!?", frame: { pose: "hop", lift: 4, eyes: "wide", mouth: "open" } },
	{ says: "ケロロ", frame: { eyes: "squeezed", mouth: "smile", sink: 2, sway: 1 } },
	{ says: "ケロ~", frame: { eyes: "wink", mouth: "smirk" } },
	{ says: "ケロッ!", frame: { pose: "cheer", eyes: "happy", mouth: "laugh" }, shows: "token" },
];
const reactionTo = (count: number): (typeof REACTIONS)[number] | undefined => REACTIONS[Math.max(0, count - 1) % REACTIONS.length];

/** What he answers to poke number `count`. On the floor he has less to say. */
export const croakTo = (scene: KaeruScene, count: number): string => (scene === "dizzy" ? "ケロ…" : (reactionTo(count)?.says ?? ""));

/** The scene's frame, changed to his answer to poke number `count`. A poke gets all of him: he wakes up, or opens his eyes on the floor. */
export function pokedFrame(frame: SceneFrame, scene: KaeruScene, count: number, palette: EntenPalette): SceneFrame {
	const { frame: answer = {}, shows } = reactionTo(count) ?? {};
	const { props = [], pose = "sit", ...reaction } = answer;
	return {
		...frame,
		look: AHEAD,
		sink: 0,
		lift: 0,
		sway: 0,
		held: [],
		...reaction,
		pose: scene === "dizzy" ? "flop" : pose,
		props: [...(scene === "asleep" ? [] : frame.props), ...props, ...(shows ? [...stamp(THEMES[palette].token, 10, -11), ...rays([13, -8], 7, 9)] : [])],
	};
}

/** The lights of his suit in this palette, if it has any. */
const dash = (palette: EntenPalette, heading: -1 | 1): Array<Layer> => {
	const { lights } = THEMES[palette];
	return lights ? dashTrail(lights, heading) : [];
};

/** Hopping off or coming back, to the right unless `heading` says otherwise: his things stay behind, his hat does not. */
export const hoppingFrame = (frame: SceneFrame, palette: EntenPalette, heading: -1 | 1 = 1): SceneFrame => ({
	...frame,
	pose: "hop",
	eyes: "open",
	look: AHEAD,
	mouth: "laugh",
	sink: 0,
	sway: 0,
	lift: 0,
	puffed: false,
	loose: 0,
	behind: dash(palette, heading),
	held: [],
	props: [],
});

/** Cloth over his head and the lines down to his shoulders. Row 0 is the top of his eyes. */
const CHUTE: ReadonlyArray<Layer> = [
	line("N", [1, -9], [5, 1]),
	line("N", [8, -9], [10, 3]),
	line("N", [17, -9], [15, 3]),
	line("N", [24, -9], [20, 1]),
	...stamp(
		[
			"..........VVVVVV..........",
			"......CCCVVVVVVVVCCC......",
			"....CCCCCVVVVVVVVCCCCC....",
			"...VCCCCVVVVVVVVVVCCCCV...",
			"..VVCCCCVVVVVVVVVVCCCCVV..",
			".VVVCCCCVVVVVVVVVVCCCCVVV.",
			".VVVCCCCVVVVVVVVVVCCCCVVV.",
			"VVVVCCCCVVVVVVVVVVCCCCVVVV",
			"VVVVCCCCVVVVVVVVVVCCCCVVVV",
			"UU..XXXX..UUUUUU..XXXX..UU",
		],
		0,
		-18,
	),
];
/** The same with the palette's picture on it. */
const chuteOf = (palette: EntenPalette): ReadonlyArray<Layer> => [...CHUTE, ...stamp(THEMES[palette].token, 10, -16)];
const CHUTE_OPENING: ReadonlyArray<Layer> = [
	line("N", [11, -5], [10, 3]),
	line("N", [14, -5], [15, 3]),
	...stamp(["...VVVV...", "..CVVVVC..", ".CCVVVVCC.", ".CCVVVVCC.", ".CCVVVVCC.", "..XUUUUX.."], 8, -11),
];
/** After the landing it lies next to him. */
const CHUTE_DOWN: ReadonlyArray<Layer> = stamp(
	[".....CCVVV.......", "..VCCCCVVVVCC....", ".VVCCCCVVVVCCCVV.", "VVVCCCCVVVVCCCVVV", ".UUXXXXUUUUXXXUU."],
	KAERU_COLS,
	16,
);

/** The scene's frame, changed to what he does in the air. His things stay behind; his hat does not. */
export function flightFrame(frame: SceneFrame, { stage, lean, chute }: Flight, palette: EntenPalette): SceneFrame {
	const air: SceneFrame = { ...hoppingFrame(frame, palette), behind: [], bike: undefined, eyes: frame.eyes === "crossed" ? "crossed" : "open" };
	const { lights } = THEMES[palette];
	const hanging = lean < 0 ? "hangLeft" : lean > 0 ? "hangRight" : "hang";
	switch (stage) {
		case "held":
			// Swung about, he enjoys it.
			return { ...air, pose: hanging, look: [lean === 0 ? 0 : lean, -1], mouth: lean === 0 ? "smile" : "laugh", eyes: lean === 0 ? air.eyes : "happy" };
		case "falling":
			return {
				...air,
				eyes: "wide",
				mouth: "yawn",
				behind: lights ? [4, 21].flatMap((x) => [line(lights[0], [x, -14], [x, 2]), line(lights[1], [x + 1, -8], [x + 1, 2])]) : [],
			};
		case "opening":
			return { ...air, pose: hanging, eyes: "squeezed", mouth: "grit", worn: [...frame.worn, ...CHUTE_OPENING] };
		case "gliding":
			return { ...air, pose: hanging, eyes: "happy", worn: [...frame.worn, ...chuteOf(palette)] };
		case "landed":
			return { ...air, pose: "sit", eyes: chute ? "happy" : "squeezed", mouth: chute ? "smile" : "flat", sink: 2, props: chute ? CHUTE_DOWN : [] };
		default:
			return { ...air, behind: dash(palette, lean < 0 ? -1 : 1) };
	}
}
