import { range, toPath, type Point } from "./geometry.ts";
import { createLoopNoise, createRandom } from "./noise.ts";

/**
 * The texture of the `ukiyoe` look: a woodblock print shows the grain of the cherry block (mokume) in its large flat
 * areas. Here that is a set of long, gently wandering lines across the tile, a few of them swirling round a knot, drawn
 * faintly in one stroke (static, no filters). Canvas coordinates (1024).
 */

export type PrintLook = { woodgrain: string; knots: string };

const SIZE = 1024;
const GRAIN = { lines: 34, wander: 7, wavelength: 3, knots: 3, knotRings: 4 } as const;

export function createPrintLook(seed: number): PrintLook {
	const random = createRandom(seed);
	const knots: Array<Point> = Array.from({ length: GRAIN.knots }, () => [120 + random() * 780, 120 + random() * 780]);
	const lines = range(0, GRAIN.lines - 1, GRAIN.lines - 1).map((k) => {
		const y0 = (k + 0.5 + (random() - 0.5) * 0.5) * (SIZE / GRAIN.lines);
		const noise = createLoopNoise(seed + 17 * k, GRAIN.wavelength);
		const points = range(-20, SIZE + 20, 64).map((x): Point => {
			// Lines bow round the knots, the way grain flows round a branch.
			const bow = knots.reduce((sum, [kx, ky]) => {
				const d = Math.hypot(x - kx, y0 - ky);
				return sum + Math.sign(y0 - ky) * 26 * Math.exp(-((d / 90) ** 2));
			}, 0);
			return [x, y0 + GRAIN.wander * noise(x / SIZE) + bow];
		});
		return toPath(points, false);
	});
	const rings = knots.flatMap(([kx, ky]) =>
		range(1, GRAIN.knotRings, GRAIN.knotRings - 1).map((r) =>
			toPath(
				range(0, 2 * Math.PI, 28).map((t): Point => [kx + Math.cos(t) * r * 9, ky + Math.sin(t) * r * 4.5]),
				true,
			),
		),
	);
	return { woodgrain: lines.join(""), knots: rings.join("") };
}
