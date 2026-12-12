import { bristleStroke, type BristleStroke } from "./brush.ts";
import { arc, circlePath, range, strokeOutline, taper, toPath, type Point } from "./geometry.ts";
import { scatterBlobs, type Blob, type BlobSpec } from "./blobs.ts";
import { createKoiDetail, type FinArt, type KoiDetail } from "./koi-detail.ts";
import { createLoopNoise, createRandom, densify, FINE_EDGE, INK_EDGE, roughen } from "./noise.ts";

/**
 * The koi taijitu: two koi as the halves of a yin-yang. The black koi's head is the top lobe, its tail tip the
 * bottom of the circle; the red koi is the point mirror. The taijitu dots are their eyes, a brushed arc behind
 * each eye is the gill, and each tail flares outside the rim as a translucent fin.
 *
 * Local frame: centre (0, 0), black head up (−y), y down. `EntenArt` rotates the whole thing −45°.
 */

export type KoiSpec = {
	radius: number;
	/** Fin height as a fraction of the radius. */
	finHeight: number;
	/** How far the fin trails along the rim, in degrees. */
	finSpan: number;
	/** Glyph drawing: no gills, fin rays or pigment mottling, larger eyes. */
	simple: boolean;
	seed: number;
};

export type { FinArt };

export type KoiArt = {
	/** The whole disc. Painted red; the black half sits on top, so the two never leave a hairline gap. */
	disc: string;
	blackHalf: string;
	/** The black koi's outer edge only (open path, no seam), for the pale rim that lifts it off a dark tile. */
	rim: string;
	/** Line width of that rim: heavier in the glyph so it still shows at 16–64 px. */
	rimWidth: number;
	/** The S between the halves (open path), for the darker wet edge on the red side. */
	seam: string;
	/** Paper eye in the black head, ink eye in the red head. */
	eyes: { paper: string; ink: string };
	gills: { paper: Array<BristleStroke>; ink: Array<BristleStroke> };
	/** Soft blotches of lighter/darker pigment that keep the big flat areas from looking printed. */
	mottles: { black: Array<Blob>; redDark: Array<Blob>; redLight: Array<Blob> };
	/** Full drawing gets a noise texture over each half (the glyph stays clean at small sizes). */
	textured: boolean;
	/** Fine pigment grain over the disc (one path of specks); callers clip it to each half. */
	grain: string;
	fins: { black: FinArt; red: FinArt };
	/** Barbels, pectoral and dorsal fins, patches and scale size (see `koi-detail.ts`). */
	detail: KoiDetail;
};

/** Eye position (fraction of the radius) of the black koi; the red koi's is mirrored. */
const EYE = { x: 0.2, y: -0.47, radius: 0.105, simpleRadius: 0.13 } as const;

/** Gill arc behind the eye, as fractions of the radius. */
const GILL = { x: -0.1, bulge: -0.11, top: -0.9, length: 0.74, width: 0.022 } as const;

/** Pigment grain: many tiny specks spread over the disc. */
const GRAIN = { count: 420, minRadius: 1.2, radiusSpread: 3.2 } as const;

/** Pigment blotches (radii as fractions of R). Broad, gentle ones for the vermilion wash… */
const RED_MOTTLE: BlobSpec = { count: 14, minRadius: 0.12, radiusSpread: 0.22, minStrength: 0.3, strengthSpread: 0.7 };
/** …and many smaller ones for the ink, which pools and dries unevenly. */
const INK_MOTTLE: BlobSpec = { count: 60, minRadius: 0.04, radiusSpread: 0.12, minStrength: 0.3, strengthSpread: 0.7 };

/** Fins: a notch two-thirds along gives the forked tail; `lag` makes the tip trail behind the rim. */
const FIN = { steps: 70, notchAt: 0.66, notchWidth: 0.075, notchDepth: 0.7, flutter: 0.25, lagDeg: 10, rayEvery: 7 } as const;

/** Width of the black koi's pale rim line in the dark theme (canvas units). */
const RIM_WIDTH = { full: 3.2, simple: 9 } as const;

/** Degrees per outline vertex on the rim. */
const RIM_STEP = 1;

export function createKoiArt(spec: KoiSpec): KoiArt {
	const { radius: R, simple, seed } = spec;
	const rim = createRimRadius(R, seed);
	const rimPoint = (deg: number): Point => {
		const rad = (deg * Math.PI) / 180;
		const r = rim(deg);
		return [r * Math.cos(rad), r * Math.sin(rad)];
	};

	// Disc: the rough rim all the way round.
	const disc = range(0, 360 - RIM_STEP, 360 / RIM_STEP - 1).map(rimPoint);

	// Seam: right side of the top lobe, then left side of the bottom lobe (top → centre → bottom).
	const seamPoints = roughen([...arc([0, -R / 2], R / 2, -90, 90, 90), ...arc([0, R / 2], R / 2, 270, 90, 90).slice(1)], seed + 1, FINE_EDGE, false);
	seamPoints[0] = rimPoint(270);
	seamPoints[seamPoints.length - 1] = rimPoint(90);

	// Black half: rim from the top down the left side to the bottom, then back up the seam.
	const blackRim = range(270, 90, 180 / RIM_STEP).map(rimPoint);
	const blackHalf = [...blackRim, ...[...seamPoints].reverse().slice(1, -1)];

	const eyeRadius = R * (simple ? EYE.simpleRadius : EYE.radius);
	const eye = (center: Point, eyeSeed: number) => toPath(roughen(arc(center, eyeRadius, 0, 360, 48).slice(0, -1), eyeSeed, FINE_EDGE));

	return {
		disc: toPath(disc),
		blackHalf: toPath(blackHalf),
		rim: toPath(blackRim, false),
		rimWidth: simple ? RIM_WIDTH.simple : RIM_WIDTH.full,
		seam: toPath(seamPoints, false),
		eyes: { paper: eye([EYE.x * R, EYE.y * R], seed + 2), ink: eye([-EYE.x * R, -EYE.y * R], seed + 3) },
		gills: simple ? { paper: [], ink: [] } : { paper: createGill(R, 1, seed + 7), ink: createGill(R, -1, seed + 9) },
		mottles: simple
			? { black: [], redDark: [], redLight: [] }
			: { black: createMottles(R, INK_MOTTLE, seed + 20), redDark: createMottles(R, RED_MOTTLE, seed + 30), redLight: createMottles(R, RED_MOTTLE, seed + 35) },
		textured: !simple,
		grain: simple ? "" : createGrain(R, seed + 60),
		fins: { black: createFin(spec, 90, seed + 40), red: createFin(spec, 270, seed + 50) },
		detail: createKoiDetail({ radius: R, simple, seed: seed + 80 }),
	};
}

/** Rim radius per angle: the circle wanders a few units in and out like a brushed edge. Periodic, so it closes cleanly. */
function createRimRadius(R: number, seed: number): (deg: number) => number {
	const circumference = 2 * Math.PI * R;
	const layers = INK_EDGE.map((wobble, k) => ({ amplitude: wobble.amplitude, noise: createLoopNoise(seed + 13 * k, circumference / wobble.wavelength) }));
	return (deg) => R + layers.reduce((sum, layer) => sum + layer.amplitude * layer.noise(deg / 360), 0);
}

/** `side` 1 = black koi (paper-coloured gill), −1 = red koi (dark gill), mirrored through the centre. */
function createGill(R: number, side: 1 | -1, seed: number): Array<BristleStroke> {
	const points = range(0, 1, 31).map((t): Point => [side * (GILL.x * R + GILL.bulge * R * Math.sin(Math.PI * t)), side * (GILL.top * R + GILL.length * R * t)]);
	return bristleStroke(points, taper(points.length, R * GILL.width, { rise: 0.3, fall: 0.45, min: 0.5 }), { bristles: 4, dry: 0.6, seed });
}

/** Tiny specks spread evenly over the disc. */
function createGrain(R: number, seed: number): string {
	const random = createRandom(seed);
	return Array.from({ length: GRAIN.count }, () => {
		const angle = random() * 2 * Math.PI;
		const distance = Math.sqrt(random()) * R;
		return circlePath(distance * Math.cos(angle), distance * Math.sin(angle), GRAIN.minRadius + random() * GRAIN.radiusSpread);
	}).join("");
}

/** Random blotches spread over the disc (callers clip them to the half they belong to). Radii are fractions of R. */
function createMottles(R: number, spec: BlobSpec, seed: number): Array<Blob> {
	const random = createRandom(seed);
	const scaled = { ...spec, minRadius: spec.minRadius * R, radiusSpread: spec.radiusSpread * R };
	return scatterBlobs(random, scaled, () => {
		const angle = random() * 2 * Math.PI;
		const distance = Math.sqrt(random()) * R * 0.9;
		return [distance * Math.cos(angle), distance * Math.sin(angle)];
	});
}

/**
 * Tail fin growing off the tail tip at `tipDeg` and streaming back along the rim (against the spin).
 * Built as an inner edge (tucked under the body) and an outer edge that rises, dips at the fork notch, and trails.
 */
function createFin(spec: KoiSpec, tipDeg: number, seed: number): FinArt {
	const { radius: R, finHeight, finSpan, simple } = spec;
	const height = R * finHeight;
	const outer: Array<Point> = [];
	const inner: Array<Point> = [];
	const rays: Array<string> = [];

	for (let i = 0; i <= FIN.steps; i++) {
		const s = i / FIN.steps;
		const angle = ((tipDeg - finSpan * s) * Math.PI) / 180;
		const rise = Math.sin((Math.PI / 2) * Math.min(1, s / 0.5)) ** 1.3;
		const notch = 1 - FIN.notchDepth * Math.exp(-(((s - FIN.notchAt) / FIN.notchWidth) ** 2));
		const h = height * rise * notch * (1 + 0.1 * FIN.flutter * Math.sin(Math.PI * s * 2 + 0.5));
		const lag = (-(FIN.lagDeg + 6 * FIN.flutter) * s ** 1.5 * Math.PI) / 180;
		const innerRadius = R - 8 + h * 0.95 * Math.max(0, (s - 0.8) / 0.2) ** 1.2;
		outer.push([(R + h) * Math.cos(angle + lag), (R + h) * Math.sin(angle + lag)]);
		inner.push([innerRadius * Math.cos(angle), innerRadius * Math.sin(angle)]);

		// Fin rays: thin dark strokes from the rim out toward the fin edge.
		if (!simple && i % FIN.rayEvery === 3 && s < 0.9) {
			const from: Point = [(R - 2) * Math.cos(angle), (R - 2) * Math.sin(angle)];
			// Stop short of the outer edge so the ray stays inside the fin.
			const to: Point = [(R + h * 0.82) * Math.cos(angle + lag), (R + h * 0.82) * Math.sin(angle + lag)];
			const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
			rays.push(toPath(strokeOutline([from, middle, to], [0.5, 1.7, 0.4])));
		}
	}

	const outline = roughen(densify([...inner, ...outer.reverse()], 6), seed, FINE_EDGE);
	return { outline: toPath(outline), rays: rays.join("") };
}
