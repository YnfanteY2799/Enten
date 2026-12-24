/**
 * Kaeru's pixels. A bigger cousin of the pond's green frog (`asciiEnten/utils/pond/frogs.ts`), front view, in the icon's vermilion.
 *
 * H skin, B body in shade, L belly, K folded leg, F foot, E white of the eye, M mouth, P pupil, '.' empty.
 */
export type KaeruPose = "sit" | "puff" | "hop" | "flop";
export type KaeruEyes = "open" | "closed" | "crossed";
export type KaeruLook = -1 | 0 | 1;
export type KaeruMouth = "smile" | "flat";

export type Ink = "H" | "B" | "L" | "K" | "F" | "E" | "M" | "P";
type Pixel = readonly [x: number, y: number];
type Pose = { rows: ReadonlyArray<string>; mouth?: ReadonlyArray<Pixel> };

/** The canvas every pose stands on, feet on its last row, so changing pose never moves the frog. */
export const KAERU_COLS = 19;
export const KAERU_ROWS = 16;

/** Left column of each 3 × 3 eye. The same in every pose. */
const EYE_COLUMNS = [4, 12] as const;
const EYE_ROW = 1;

const POSES: Record<KaeruPose, Pose> = {
	sit: {
		rows: [
			"....HHH.....HHH....",
			"...HEEEH...HEEEH...",
			"...HEEEHHHHHEEEH...",
			"...HEEEHHHHHEEEH...",
			"..HHHHHHHHHHHHHHH..",
			"..HHHHHHHHHHHHHHH..",
			"...HHHLLLLLLLHHH...",
			"..KBBLLLLLLLLLBBK..",
			"..KKBLLLLLLLLLBKK..",
			"..KKKBLLLLLLLBKKK..",
			"..FFF.FF...FF.FFF..",
		],
	},
	// The throat fills up and the mouth opens: a croak.
	puff: {
		rows: [
			"....HHH.....HHH....",
			"...HEEEH...HEEEH...",
			"...HEEEHHHHHEEEH...",
			"...HEEEHHHHHEEEH...",
			"..HHHHHHMMMHHHHHH..",
			"..HHHLLLLLLLLLHHH..",
			"..HLLLLLLLLLLLLLH..",
			"..KLLLLLLLLLLLLLK..",
			"..KKLLLLLLLLLLLKK..",
			"..KKKBLLLLLLLBKKK..",
			"..FFF.FF...FF.FFF..",
		],
		mouth: [],
	},
	// In the air: the hind legs hang down.
	hop: {
		rows: [
			"....HHH.....HHH....",
			"...HEEEH...HEEEH...",
			"...HEEEHHHHHEEEH...",
			"...HEEEHHHHHEEEH...",
			"..HHHHHHHHHHHHHHH..",
			"..HHHHHHHHHHHHHHH..",
			"...HHHLLLLLLLHHH...",
			"...BBLLLLLLLLLBB...",
			"...BBLLLLLLLLLBB...",
			"...KKBLLLLLLLBKK...",
			"...KK.FF...FF.KK...",
			"..KK...........KK..",
			"..FF...........FF..",
		],
	},
	// Flat on the floor, legs out to the sides.
	flop: {
		rows: [
			"....HHH.....HHH....",
			"...HEEEH...HEEEH...",
			"...HEEEHHHHHEEEH...",
			"...HEEEHHHHHEEEH...",
			"..HHHHHHHHHHHHHHH..",
			"..HHHHHHHHHHHHHHH..",
			"KKKBLLLLLLLLLLLBKKK",
			"FFKKKBBBBBBBBBKKKFF",
		],
		mouth: [
			[7, 5],
			[8, 4],
			[9, 5],
			[10, 4],
			[11, 5],
		],
	},
};

const MOUTHS: Record<KaeruMouth, ReadonlyArray<Pixel>> = {
	smile: [
		[6, 4],
		[7, 5],
		[8, 5],
		[9, 5],
		[10, 5],
		[11, 5],
		[12, 4],
	],
	flat: [
		[8, 5],
		[9, 5],
		[10, 5],
	],
};

const CROSS: ReadonlyArray<Pixel> = [
	[0, 0],
	[2, 0],
	[1, 1],
	[0, 2],
	[2, 2],
];

const square = (x: number, y: number, width = 1, height = 1): string => `M${x} ${y}h${width}v${height}h${-width}z`;

/** One path per ink, each row's neighbours joined into one run. */
function layRows(rows: ReadonlyArray<string>, top: number): Array<[Ink, string]> {
	const paths = new Map<Ink, string>();
	rows.forEach((row, y) => {
		for (const run of row.matchAll(/([A-Z])\1*/g)) {
			const ink = run[1] as Ink;
			paths.set(ink, (paths.get(ink) ?? "") + square(run.index, top + y, run[0].length));
		}
	});
	return [...paths];
}

const topOf = (pose: KaeruPose): number => KAERU_ROWS - POSES[pose].rows.length;

const BODIES: Record<KaeruPose, ReadonlyArray<[Ink, string]>> = {
	sit: layRows(POSES.sit.rows, topOf("sit")),
	puff: layRows(POSES.puff.rows, topOf("puff")),
	hop: layRows(POSES.hop.rows, topOf("hop")),
	flop: layRows(POSES.flop.rows, topOf("flop")),
};

/** What to paint for one still of Kaeru, back to front. */
export function drawKaeru(pose: KaeruPose, eyes: KaeruEyes, look: KaeruLook, mouth: KaeruMouth): Array<[Ink, string]> {
	const top = topOf(pose);
	const eyeTop = top + EYE_ROW;
	const layers = [...BODIES[pose]];
	const add = (ink: Ink, shape: (column: number) => string): void => {
		layers.push([ink, EYE_COLUMNS.map(shape).join("")]);
	};

	if (eyes === "closed") {
		add("H", (x) => square(x, eyeTop, 3, 3));
		add("P", (x) => square(x, eyeTop + 1, 3));
	} else if (eyes === "crossed") add("P", (x) => CROSS.map(([dx, dy]) => square(x + dx, eyeTop + dy)).join(""));
	else add("P", (x) => square(x + (look + 1) / 2, eyeTop + 1, 2, 2));

	const line = POSES[pose].mouth ?? MOUTHS[mouth];
	if (line.length > 0) layers.push(["M", line.map(([x, y]) => square(x, top + y)).join("")]);
	return layers;
}
