import { scatterBlobs, type Blob } from "./blobs.ts";
import { circlePath, range, toPath, type Point } from "./geometry.ts";
import { createRandom } from "./noise.ts";

/**
 * Washi paper, drawn instead of photographed: soft light/dark clouds for the uneven pulp, many tiny specks for grain,
 * and short curly fibres. All static, and cheap: plain fills and one thin stroke, no filters.
 */

export type PaperArt = {
	/** Large, very faint blotches of lighter and darker pulp. */
	lightClouds: Array<Blob>;
	darkClouds: Array<Blob>;
	/** Grain: two layers of small specks (one path each). */
	lightSpecks: string;
	darkSpecks: string;
	/** Fibres: short wavy strokes. */
	fibres: string;
};

const SIZE = 1024;

const CLOUDS = { count: 26, minRadius: 70, radiusSpread: 170, minStrength: 0.4, strengthSpread: 0.6 } as const;
const SPECKS = { count: 420, minRadius: 1.5, radiusSpread: 4.5 } as const;
const FIBRES = { count: 420, minLength: 4, lengthSpread: 16, wiggle: 1 } as const;

export function createPaperArt(seed: number): PaperArt {
	const random = createRandom(seed);

	const anywhere = (): [number, number] => [random() * SIZE, random() * SIZE];
	const lightClouds = scatterBlobs(random, CLOUDS, anywhere);
	const darkClouds = scatterBlobs(random, CLOUDS, anywhere);

	const specks = (count: number) =>
		Array.from({ length: count }, () => circlePath(random() * SIZE, random() * SIZE, SPECKS.minRadius + random() * SPECKS.radiusSpread)).join("");

	const fibres = Array.from({ length: FIBRES.count }, () => {
		const x = random() * SIZE;
		const y = random() * SIZE;
		const angle = random() * Math.PI;
		const length = FIBRES.minLength + random() * FIBRES.lengthSpread;
		const points = range(0, 1, 4).map((t): Point => [x + Math.cos(angle) * length * t, y + Math.sin(angle) * length * t + FIBRES.wiggle * Math.sin(t * 3)]);
		return toPath(points, false);
	}).join("");

	return { lightClouds, darkClouds, lightSpecks: specks(SPECKS.count), darkSpecks: specks(SPECKS.count), fibres };
}
