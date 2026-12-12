import { circlePath, joinPaths, lerpPoint, range, strokeOutline, taper, toPath, type Point } from "./geometry.ts";
import { createRandom } from "./noise.ts";

/**
 * Art for the break loop's clash: the abyss vortex Enten rises from, the three goldfish (Kuro, Aka, Nishiki), the sparks
 * of the hit and Magatsumi's jagged surge of calamity. Canvas coordinates unless noted.
 */

/** The vortex: ink arms spiralling in toward the disc, centred on it. */
export function createVortex(center: Point, discRadius: number, simple: boolean): string {
	const arms = simple ? 3 : 4;
	return joinPaths(
		range(0, arms - 1, arms - 1).map((k) => {
			const start = (360 / arms) * k;
			const points = range(0, 1, 40).map((s): Point => {
				const angle = ((start + 150 * s) * Math.PI) / 180;
				const radius = discRadius * (1.62 - 0.6 * s);
				return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
			});
			return toPath(strokeOutline(points, taper(points.length, discRadius * (simple ? 0.07 : 0.055), { rise: 0.35, fall: 0.5, min: 0.5, power: 1.1 })));
		}),
	);
}

/** Spiral strokes for the trails of the goldfish (canvas, relative to the disc centre added by the caller). */
export function createTrail(point: (s: number) => [number, number], center: Point): string {
	return toPath(
		range(0, 1, 90).map((s): Point => {
			const [x, y] = point(s);
			return [center[0] + x, center[1] + y];
		}),
		false,
	);
}

export type GoldfishArt = { body: string; tail: string; fins: string; spots: string };

/**
 * A small ryukin-style goldfish at the canvas centre, heading +x: a round body, a big forked veil tail, a dorsal fin.
 * `spots` are the calico patches (Nishiki only).
 */
export function createGoldfish(center: Point, length: number, seed: number, withSpots: boolean): GoldfishArt {
	const [cx, cy] = center;
	const half = length / 2;
	const body = range(0, 2 * Math.PI, 36)
		.slice(0, -1)
		.map((t): Point => {
			const x = Math.cos(t);
			const front = x > 0 ? 1 : 0.85;
			return [cx + half * 0.55 * x * (x > 0 ? 1 : 0.8), cy + half * 0.34 * Math.sin(t) * front * (1 - 0.15 * x)];
		});
	const lobe = (side: 1 | -1) => {
		const root: Point = [cx - half * 0.4, cy];
		const tip: Point = [cx - half * 1.25, cy + side * half * 0.55];
		const back: Point = [cx - half * 1.05, cy + side * half * 0.08];
		const curve = range(0, 1, 10).map((s): Point => {
			const [x, y] = lerpPoint(root, tip, s);
			return [x, y + side * half * 0.12 * Math.sin(Math.PI * s)];
		});
		return toPath([root, ...curve, back]);
	};
	const fins = toPath([
		[cx - half * 0.05, cy - half * 0.3],
		[cx - half * 0.35, cy - half * 0.62],
		[cx - half * 0.45, cy - half * 0.28],
	]);
	const random = createRandom(seed);
	const spots = withSpots
		? joinPaths(
				Array.from({ length: 4 }, () => circlePath(cx + (random() - 0.6) * half * 0.8, cy + (random() - 0.5) * half * 0.4, half * (0.08 + random() * 0.07))),
			)
		: "";
	return { body: toPath(body), tail: joinPaths([lobe(1), lobe(-1)]), fins, spots };
}

/** Sparks: short rays bursting out of the strike point (at the canvas point `at`). */
export function createSparks(at: Point, reach: number, seed: number, count: number): string {
	const random = createRandom(seed);
	return joinPaths(
		Array.from({ length: count }, (_, k) => {
			const angle = ((360 / count) * k + (random() - 0.5) * 24) * (Math.PI / 180);
			const from = reach * (0.12 + random() * 0.12);
			const to = reach * (0.55 + random() * 0.45);
			return toPath(
				[
					[at[0] + from * Math.cos(angle), at[1] + from * Math.sin(angle)],
					[at[0] + to * Math.cos(angle), at[1] + to * Math.sin(angle)],
				],
				false,
			);
		}),
	);
}

/** Magatsumi's surge: a jagged bolt down the blade line, from `from` to `to`, zig-zagging across it. */
export function createSurge(from: Point, to: Point, amplitude: number, seed: number): string {
	const random = createRandom(seed);
	const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
	const [nx, ny] = [-(to[1] - from[1]) / length, (to[0] - from[0]) / length];
	const steps = Math.round(length / 46);
	return toPath(
		range(0, 1, steps).map((s, i): Point => {
			const [x, y] = lerpPoint(from, to, s);
			const swing = i === 0 || i === steps ? 0 : (i % 2 === 0 ? 1 : -1) * amplitude * (0.4 + random() * 0.8);
			return [x + nx * swing, y + ny * swing];
		}),
		false,
	);
}

/** A soft ring of light (or dark) round the disc, as gradient stops: clear inside, the colour round the rim, clear outside. */
export const GLOW_RING = { inner: 0.56, peak: 0.7, outer: 1 } as const;
