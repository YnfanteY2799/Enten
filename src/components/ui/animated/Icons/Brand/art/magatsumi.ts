import { arc, joinPaths, range, toPath, type Point } from "./geometry.ts";
import {
	createBladeLines,
	createBladeShape,
	createHabaki,
	createHamon,
	createFuchi,
	createIto,
	createKashiraCap,
	createTsuka,
	polarShape,
	type BladeLines,
	type SwordSpec,
} from "./blade-shape.ts";
import { FINE_EDGE, roughen } from "./noise.ts";

/**
 * Magatsumi, the blade of calamity: polished steel with a frosted, finely toothed hamon, a silver habaki, a bright gold
 * chrysanthemum tsuba (a ring of rounded petals around an open figure-eight), a long black tsuka with white diamonds and
 * an engraved silver kashira. The glyph keeps the silhouette: steel, a soft hamon band, a gold lobed disc, the handle.
 *
 * Same local frame as `blade-shape.ts` (tsuba at 0, tip along +x, edge toward +y).
 */

export type MagatsumiArt = {
	kind: "magatsumi";
	/** Blade silhouette (filled with the steel sheen). */
	blade: string;
	/** The shinogi-ji (the flat between the back and the ridge), drawn a shade darker than the hira. */
	shinogiJi: string;
	/** Frosted band between the hamon and the edge, and the fine toothed line that bounds it (empty for the glyph). */
	hamonBand: string;
	hamonLine: string;
	/** Back line, edge hairline, ridge, yokote and the highlight streaks on the steel. */
	lines: BladeLines;
	habaki: string;
	/** Engraved lines on the habaki (full drawing only). */
	habakiLines: string;
	/** Gold petal ring + figure-eight (nonzero fill: solids clockwise, openings counter-clockwise). */
	tsuba: string;
	/** The openings of the figure-eight and inside the petal ring, shaded dark so they read as pierced (full only). */
	tsubaOpenings: string;
	/** Engraved grooves between the petals and around the inner rim. */
	tsubaGrooves: string;
	tsubaRadius: number;
	tsuka: string;
	/** The ito: crossing cords (draw wide, then thin as a highlight), the sharkskin diamonds between them, and the cord width. */
	cords: string;
	cordWidth: number;
	diamonds: string;
	/** The thin collar against the tsuba and its engraved line. */
	fuchi: string;
	fuchiLine: string;
	kashira: string;
	/** The ring between kashira collar and dome, and a tiny flower boss (full drawing only). */
	kashiraLines: string;
	bladeHalfWidth: number;
};

/** The tsuba is a disc seen at an angle: squashed along the blade. */
export const TSUBA_SQUASH = 0.56;
/** Handle width as a share of the blade width at the tsuba (before the hourglass waist), and the cord pattern. */
export const TSUKA = {
	/** v7.0: 0.74 of a 38 wide blade (28) in the full drawing, 0.8 of 56 (45) in the glyph; v6.9 was 0.8 of 42 and of 68. */
	width: { full: 0.74, glyph: 0.8 },
	itoCount: { full: 9, glyph: 4 },
	cell: { full: 0.62, glyph: 0.64 },
	fuchi: { full: 9, glyph: 12 },
	kashira: { full: 17, glyph: 22 },
} as const;

const PETALS = { full: 18, glyph: 12 } as const;

export function createMagatsumiArt(spec: SwordSpec): MagatsumiArt {
	const { width: wb, hilt, simple, seed } = spec;
	const shape = createBladeShape(spec);
	const { bend, halfWidth } = shape;

	// Hamon: small sawtooth teeth riding a slow notare wave (full); one soft wave for the glyph.
	const tooth = (x: number) => 1 - Math.abs(((x / 8) % 2) - 1) * 2;
	const hamon = simple
		? createHamon(shape, 34, (x) => 0.45 + 0.1 * Math.abs(Math.sin(x / 46)), 60)
		: createHamon(shape, 34, (x) => 0.5 + 0.06 * Math.sin(x / 53) + 0.03 * Math.sin(x / 19) + 0.05 * tooth(x), 320);

	// The habaki peeks out just past the tsuba's rim on the blade side.
	const tsuba = createChrysanthemumTsuba(wb, simple, seed + 5);
	const rim = tsuba.tsubaRadius * TSUBA_SQUASH;
	const fuchiLength = simple ? TSUKA.fuchi.glyph : TSUKA.fuchi.full;
	const tsuka = createTsuka(shape, hilt, wb * (simple ? TSUKA.width.glyph : TSUKA.width.full), -rim - 1, 7);
	const ito = createIto(
		shape,
		tsuka,
		simple ? TSUKA.itoCount.glyph : TSUKA.itoCount.full,
		-rim - fuchiLength - 2,
		-hilt + 2,
		simple ? TSUKA.cell.glyph : TSUKA.cell.full,
	);
	const fuchi = createFuchi(shape, tsuka, rim, fuchiLength);
	const kashira = createKashiraCap(shape, tsuka, simple ? TSUKA.kashira.glyph : TSUKA.kashira.full, !simple);
	const [habakiFrom, habakiTo] = [rim - 8, rim + (simple ? 14 : 17)];

	return {
		kind: "magatsumi",
		blade: shape.blade,
		shinogiJi: shape.shinogiJi,
		hamonBand: hamon.band,
		hamonLine: simple ? "" : hamon.line,
		lines: createBladeLines(shape, spec, habakiTo),
		habaki: createHabaki(shape, habakiFrom, habakiTo),
		habakiLines: simple
			? ""
			: joinPaths(
					[0.35, 0.6].map((share) => {
						const x = habakiFrom + (habakiTo - habakiFrom) * share;
						return toPath(
							[
								[x - 3, bend(x) - halfWidth(x) - 2],
								[x + 4, bend(x) + halfWidth(x) + 2],
							],
							false,
						);
					}),
				),
		...tsuba,
		tsuka: tsuka.path,
		cords: ito.cords,
		cordWidth: ito.pitch * (simple ? 0.17 : 0.15),
		diamonds: ito.diamonds,
		fuchi: fuchi.path,
		fuchiLine: simple ? "" : fuchi.line,
		kashira: kashira.path,
		kashiraLines: simple ? "" : kashira.lines,
		bladeHalfWidth: shape.bladeHalfWidth,
	};
}

/**
 * Gold chrysanthemum tsuba. The outer edge is a ring of rounded petals (|sin|^0.45 gives broad round heads and narrow
 * valleys); inside it an open figure-eight of two linked rings along the blade, the blade passing through the front one.
 */
function createChrysanthemumTsuba(wb: number, simple: boolean, seed: number): Pick<MagatsumiArt, "tsuba" | "tsubaOpenings" | "tsubaGrooves" | "tsubaRadius"> {
	const radius = wb * (simple ? 1.32 : 1.45);
	const petals = simple ? PETALS.glyph : PETALS.full;
	const depth = simple ? 0.13 : 0.11;
	const petalRadius = (t: number) => radius * (1 - depth + depth * Math.abs(Math.sin((petals / 2) * t)) ** 0.45);
	const outer = toPath(roughen(polarShape([0, 0], petalRadius, TSUBA_SQUASH, petals * 12), seed, FINE_EDGE));
	const circle = (center: Point, r: number, clockwise: boolean) =>
		toPath(polarShape(center, () => r, TSUBA_SQUASH, 40, clockwise).map(([x, y]): Point => [x, y]));

	if (simple) return { tsuba: outer, tsubaOpenings: "", tsubaGrooves: "", tsubaRadius: radius };

	// Inner rim of the petal ring, then the figure-eight: two rings overlapping a little at the waist so they read as one
	// linked piece. Offsets along x are squashed like the rest of the disc.
	const inner = radius * 0.6;
	const ringOffset = radius * 0.29;
	const ringOuter = radius * 0.315;
	const ringInner = radius * 0.225;
	const tsuba = joinPaths([
		outer,
		circle([0, 0], inner, false),
		circle([ringOffset * TSUBA_SQUASH, 0], ringOuter, true),
		circle([-ringOffset * TSUBA_SQUASH, 0], ringOuter, true),
		circle([ringOffset * TSUBA_SQUASH, 0], ringInner, false),
		circle([-ringOffset * TSUBA_SQUASH, 0], ringInner, false),
	]);

	// Grooves between the petals (from the inner rim out to each valley) and a fine line just outside the inner rim.
	const grooves = range(0, petals - 1, petals - 1).map((k) => {
		const t = (2 * Math.PI * k) / petals;
		const from = inner * 1.06;
		const to = petalRadius(t) * 0.97;
		return toPath(
			[
				[from * TSUBA_SQUASH * Math.cos(t), from * Math.sin(t)],
				[to * TSUBA_SQUASH * Math.cos(t), to * Math.sin(t)],
			],
			false,
		);
	});
	const rimLine = toPath(
		arc([0, 0], inner * 1.08, 0, 360, 48).map(([x, y]): Point => [x * TSUBA_SQUASH, y]),
		true,
	);
	const tsubaOpenings = circle([0, 0], inner, true);
	return { tsuba, tsubaOpenings, tsubaGrooves: joinPaths([...grooves, rimLine]), tsubaRadius: radius };
}
