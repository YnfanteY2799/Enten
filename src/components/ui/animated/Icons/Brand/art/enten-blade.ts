import { arc, circlePath, joinPaths, range, strokeOutline, taper, toPath, type Point } from "./geometry.ts";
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
import { TSUBA_SQUASH, TSUKA } from "./magatsumi.ts";
import { createRandom, FINE_EDGE, roughen } from "./noise.ts";

/**
 * Enten, Chihiro's blade: a long, matte black blade whose edge is a bright white hamon with a bold, irregular
 * gunome/notare boundary (about a quarter of the blade's width), a short gold habaki, an antique bronze mokko tsuba
 * with a raised rim and a goldfish in relief (fins and tail curling around a central ring, a small round eye hole at the
 * lower right), black ito over white samegawa diamonds, and a brass kashira.
 *
 * Same silhouette and local frame as Magatsumi (`blade-shape.ts`), so either sword fits the same glint, flash and slot.
 */

export type EntenBladeArt = {
	kind: "enten";
	blade: string;
	/** White edge band (the hamon) and its misty boundary line (full drawing only). */
	hamonBand: string;
	hamonLine: string;
	/** The shinogi-ji, a deeper black than the polished hira, and a broad soft lacquer sheen on the hira (full only). */
	shinogiJi: string;
	sheen: string;
	/** Back line, edge hairline, ridge, yokote and the specular streaks of the polished black steel. */
	lines: BladeLines;
	habaki: string;
	/** Bronze mokko plate, its raised rim, the goldfish relief and the eye hole. */
	tsuba: string;
	tsubaRim: string;
	tsubaRelief: string;
	tsubaEye: string;
	tsubaRadius: number;
	tsuka: string;
	/** The ito: crossing cords (draw wide, then thin as a highlight), the sharkskin diamonds between them, and the cord width. */
	cords: string;
	cordWidth: number;
	diamonds: string;
	/** Sharkskin nodules inside the diamonds (full only). */
	samegawa: string;
	/** The thin brass collar against the tsuba and its line. */
	fuchi: string;
	fuchiLine: string;
	kashira: string;
	kashiraLine: string;
	bladeHalfWidth: number;
};

export function createEntenBladeArt(spec: SwordSpec): EntenBladeArt {
	const { width: wb, hilt, simple, seed } = spec;
	const shape = createBladeShape(spec);
	const { bend, halfWidth, yokote } = shape;

	// Hamon boundary: rounded gunome heads of uneven height, riding a slow notare swell, with a few sharp teeth (togari).
	const random = createRandom(seed + 40);
	const heads = Array.from({ length: 64 }, () => 0.55 + 0.45 * random());
	const gunome = (x: number) => {
		const period = simple ? 70 : 44;
		const k = Math.floor(x / period);
		const phase = (x / period) % 1;
		return (heads[k % heads.length] ?? 1) * Math.sin(Math.PI * phase) ** 0.6;
	};
	const togari = (x: number) => Math.max(0, 1 - Math.abs(((x / 71) % 1) - 0.5) * 9);
	const offset = simple ? (x: number) => 0.6 - 0.24 * gunome(x) : (x: number) => 0.55 - 0.42 * gunome(x) - 0.08 * Math.sin(x / 97) - 0.12 * togari(x);
	const hamon = createHamon(shape, 30, offset, simple ? 90 : 420);

	// The lacquer sheen: a broad soft band across the upper hira, brightest a third of the way down the blade.
	const sheenLine = range(60, yokote - 30, 40).map((x): Point => [x, bend(x) - halfWidth(x) * 0.2]);
	const sheen = simple ? "" : toPath(strokeOutline(sheenLine, taper(sheenLine.length, halfWidth(0) * 0.16, { rise: 0.35, fall: 0.5, min: 0.5, power: 1.4 })));

	// A short gold habaki just past the tsuba's rim.
	const tsuba = createGoldfishTsuba(wb, simple, seed + 7);
	const rim = tsuba.tsubaRadius * 0.86 * TSUBA_SQUASH;
	const fuchiLength = simple ? TSUKA.fuchi.glyph : TSUKA.fuchi.full;
	const tsuka = createTsuka(shape, hilt, wb * (simple ? TSUKA.width.glyph : TSUKA.width.full), -rim - 1, 9);
	const ito = createIto(
		shape,
		tsuka,
		simple ? TSUKA.itoCount.glyph : TSUKA.itoCount.full,
		-rim - fuchiLength - 2,
		-hilt + 2,
		simple ? TSUKA.cell.glyph : TSUKA.cell.full,
	);
	const fuchi = createFuchi(shape, tsuka, rim, fuchiLength);
	const kashira = createKashiraCap(shape, tsuka, simple ? TSUKA.kashira.glyph : TSUKA.kashira.full, false);
	const nodules = createRandom(seed + 60);
	const samegawa = simple
		? ""
		: joinPaths(
				ito.centers.flatMap(([x, y]) =>
					Array.from({ length: 3 }, () =>
						circlePath(x + (nodules() - 0.5) * ito.pitch * 0.3, y + (nodules() - 0.5) * tsuka.half(x) * 0.5, 0.7 + nodules() * 0.5),
					),
				),
			);

	return {
		kind: "enten",
		blade: shape.blade,
		hamonBand: hamon.band,
		hamonLine: simple ? "" : hamon.line,
		shinogiJi: shape.shinogiJi,
		sheen,
		lines: createBladeLines(shape, spec, rim + (simple ? 11 : 12)),
		habaki: createHabaki(shape, rim - 7, rim + (simple ? 11 : 12)),
		...tsuba,
		tsuka: tsuka.path,
		cords: ito.cords,
		cordWidth: ito.pitch * (simple ? 0.17 : 0.15),
		diamonds: ito.diamonds,
		samegawa,
		fuchi: fuchi.path,
		fuchiLine: simple ? "" : fuchi.line,
		kashira: kashira.path,
		kashiraLine: simple ? "" : kashira.lines,
		bladeHalfWidth: shape.bladeHalfWidth,
	};
}

/** Maps a point on the tsuba face (unsquashed, centred) onto the drawing. */
const toFace = ([x, y]: Point): Point => [x * TSUBA_SQUASH, y];

/**
 * Bronze mokko tsuba: a rounded square (superellipse) with shallow notches at the corners, a raised rim, and a goldfish
 * curled in relief around a central ring.
 */
function createGoldfishTsuba(
	wb: number,
	simple: boolean,
	seed: number,
): Pick<EntenBladeArt, "tsuba" | "tsubaRim" | "tsubaRelief" | "tsubaEye" | "tsubaRadius"> {
	const radius = wb * (simple ? 1.32 : 1.5);
	const power = 3.2;
	// Flat sides along and across the blade, the mokko notches at the corners.
	const mokko = (t: number) => {
		const u = t;
		const square = 1 / (Math.abs(Math.cos(u)) ** power + Math.abs(Math.sin(u)) ** power) ** (1 / power);
		const corner = (((u % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2)) - Math.PI / 4;
		return radius * 0.86 * square * (1 - 0.06 * Math.exp(-((corner / 0.09) ** 2)));
	};
	const plate = toPath(roughen(polarShape([0, 0], mokko, TSUBA_SQUASH, 160), seed, FINE_EDGE));
	const rimInner = polarShape([0, 0], (t) => mokko(t) * 0.84, TSUBA_SQUASH, 120);

	// The goldfish: a C-shaped ring (open toward the lower right, where the eye sits), with the tail and fins as tapered
	// curls sweeping around it.
	const ringRadius = radius * (simple ? 0.3 : 0.28);
	const ringPoints = arc([0, 0], ringRadius, 62, 378, 40);
	const ringWidth = radius * (simple ? 0.09 : 0.07);
	const ring = toPath(
		strokeOutline(
			ringPoints,
			ringPoints.map(() => ringWidth),
		).map(toFace),
	);
	// The head closes the C at the lower right, with the eye pierced through it.
	const headAngle = (40 * Math.PI) / 180;
	const head: Point = [ringRadius * Math.cos(headAngle), ringRadius * Math.sin(headAngle)];
	const headShape = toPath(
		arc(head, radius * (simple ? 0.14 : 0.12), 0, 360, 24)
			.slice(0, -1)
			.map(toFace),
	);
	const tsubaEye = circlePath(...toFace([head[0] + radius * 0.02, head[1] + radius * 0.015]), radius * (simple ? 0.075 : 0.055));
	if (simple) return { tsuba: plate, tsubaRim: toPath(rimInner), tsubaRelief: joinPaths([ring, headShape]), tsubaEye, tsubaRadius: radius };

	const curl = (start: number, sweep: number, from: number, to: number, width: number) => {
		const points = range(0, 1, 30).map((s): Point => {
			const angle = ((start + sweep * s) * Math.PI) / 180;
			const r = radius * (from + (to - from) * s + 0.05 * Math.sin(Math.PI * s));
			return [r * Math.cos(angle), r * Math.sin(angle)];
		});
		return toPath(strokeOutline(points, taper(points.length, radius * width, { rise: 0.1, fall: 0.6, min: 0.6, power: 1.2 })).map(toFace));
	};
	const relief = joinPaths([
		ring,
		headShape,
		// Tail: two long curls off the top-left, sweeping clockwise around the ring.
		curl(150, 150, 0.36, 0.62, 0.075),
		curl(170, 165, 0.42, 0.7, 0.05),
		// Fins: shorter curls underneath, curling the other way.
		curl(110, -120, 0.4, 0.58, 0.05),
		curl(20, 70, 0.44, 0.6, 0.04),
	]);
	return { tsuba: plate, tsubaRim: toPath(rimInner), tsubaRelief: relief, tsubaEye, tsubaRadius: radius };
}
