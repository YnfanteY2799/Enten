import { arc, joinPaths, lerpPoint, toPath, type Point } from "./geometry.ts";
import { roughen, type Wobble } from "./noise.ts";

/**
 * The print furniture of the ukiyo-e entrance, besides the wave:
 * - suyari-gasumi: the long, flat mist bands with stepped rounded ends that float across Hiroshige's landscapes;
 * - ichimonji bokashi: the band of Prussian blue wiped across the top of the sky, fading downward (the gradient lives in
 *   the defs; here only its extent);
 * - kentō: the registration notches cut in every block (the L-shaped kagi at a corner and the straight hikitsuke along an
 *   edge) that line each colour up with the keyblock;
 * - a hanko seal reading 淵天 (Enten, "abyss heaven") in white seal-script strokes on vermilion.
 * All coordinates are on the 1024 canvas.
 */

export type MistBand = { d: string };

export type PrintArt = {
	/** Left and right mist bands (they slide in from their own side and part back out). */
	mist: [left: MistBand, right: MistBand];
	/** Bottom edge of the sky's bokashi band (canvas y where it has faded out). */
	skyDepth: number;
	kento: string;
	kentoWidth: number;
	seal: { x: number; y: number; width: number; height: number; outline: string; glyphs: string; strokeWidth: number };
	/** The sun's keyblock ring, drawn before the vermilion block registers into it. */
	sunRing: { width: number };
};

/** A mist band: a long capsule with a shorter step on top at one end, the classic stepped suyari-gasumi silhouette. */
function mistBand(x: number, y: number, length: number, height: number, step: { at: number; length: number; height: number }): MistBand {
	const capsule = (left: number, top: number, width: number, h: number): Array<Point> => {
		const rr = h / 2;
		return [...arc([left + width - rr, top + rr], rr, -90, 90, 10), ...arc([left + rr, top + rr], rr, 90, 270, 10)];
	};
	const main = capsule(x, y, length, height);
	const top = capsule(x + step.at, y - step.height * 0.8, step.length, step.height);
	return { d: joinPaths([toPath(main), toPath(top)]) };
}

/** Very slight edge wobble on the seal: cut stone or wood, not a vector rectangle. */
const SEAL_EDGE_POINTS = 8;
const SEAL_EDGE: ReadonlyArray<Wobble> = [
	{ amplitude: 1.6, wavelength: 18 },
	{ amplitude: 0.8, wavelength: 6 },
];

/**
 * Seal-script (tensho) strokes in a 100×100 box. Simplified, but in the spirit of the small-seal forms:
 * 淵: the water radical as a central wavy line with broken side strokes, then the "deep pool" frame with its eddy.
 * 天: two horizontals, the spine, and the figure's two sweeping legs.
 */
const GLYPH_EN: ReadonlyArray<ReadonlyArray<Point>> = [
	[
		[18, 6],
		[12, 22],
		[22, 40],
		[12, 60],
		[21, 78],
		[15, 94],
	],
	[
		[4, 24],
		[6, 40],
	],
	[
		[30, 22],
		[28, 38],
	],
	[
		[4, 62],
		[7, 80],
	],
	[
		[30, 60],
		[28, 78],
	],
	[
		[44, 8],
		[44, 94],
	],
	[
		[92, 8],
		[92, 94],
	],
	[
		[44, 8],
		[92, 8],
	],
	[
		[68, 16],
		[60, 34],
		[76, 52],
		[60, 70],
		[68, 88],
	],
	[
		[40, 50],
		[54, 50],
	],
	[
		[82, 50],
		[96, 50],
	],
];
const GLYPH_TEN: ReadonlyArray<ReadonlyArray<Point>> = [
	[
		[18, 10],
		[82, 10],
	],
	[
		[6, 40],
		[94, 40],
	],
	[
		[50, 10],
		[50, 56],
	],
	[
		[50, 56],
		[40, 74],
		[26, 86],
		[12, 94],
	],
	[
		[50, 56],
		[60, 74],
		[74, 86],
		[88, 94],
	],
];

export function glyphPath(strokes: ReadonlyArray<ReadonlyArray<Point>>, x: number, y: number, size: number): string {
	return joinPaths(
		strokes.map((stroke) =>
			toPath(
				stroke.map(([px, py]) => [x + (px / 100) * size, y + (py / 100) * size] as Point),
				false,
			),
		),
	);
}

export type PrintSpec = { isGlyph: boolean };

export function createPrintArt({ isGlyph }: PrintSpec): PrintArt {
	const seal = isGlyph ? { x: 70, y: 92, width: 120, height: 212 } : { x: 84, y: 96, width: 112, height: 196 };
	const pad = seal.width * 0.16;
	const glyphSize = seal.width - 2 * pad;
	const corners: Array<Point> = [
		[seal.x, seal.y],
		[seal.x + seal.width, seal.y],
		[seal.x + seal.width, seal.y + seal.height],
		[seal.x, seal.y + seal.height],
	];
	// Densify each edge so the wobble has points to move.
	const edge = corners.flatMap((from, i) => {
		const to = corners[(i + 1) % corners.length] ?? from;
		return Array.from({ length: SEAL_EDGE_POINTS }, (_, k) => lerpPoint(from, to, k / SEAL_EDGE_POINTS));
	});
	const outline = toPath(roughen(edge, isGlyph ? 77 : 71, SEAL_EDGE));
	const glyphGap = seal.height - 2 * pad - 2 * glyphSize;
	const glyphs = joinPaths([
		glyphPath(GLYPH_EN, seal.x + pad, seal.y + pad, glyphSize),
		glyphPath(GLYPH_TEN, seal.x + pad, seal.y + pad + glyphSize + glyphGap, glyphSize),
	]);

	return {
		mist: [mistBand(-90, 300, 520, 74, { at: 170, length: 250, height: 58 }), mistBand(600, 176, 520, 64, { at: 70, length: 230, height: 50 })],
		skyDepth: 380,
		kento: isGlyph
			? ""
			: joinPaths([
					toPath(
						[
							[858, 930],
							[910, 930],
							[910, 878],
						],
						false,
					),
					toPath(
						[
							[318, 952],
							[450, 952],
						],
						false,
					),
				]),
		kentoWidth: 5,
		seal: { ...seal, outline, glyphs, strokeWidth: isGlyph ? 13 : 7.5 },
		sunRing: { width: isGlyph ? 16 : 8 },
	};
}
