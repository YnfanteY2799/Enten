import { ditherAt, layCell, scatter, type Rgb } from "@/components/ui/dither/dither.ts";
import { lerp } from "@/components/ui/animated/backgrounds/asciiEnten/utils/math.ts";

import type { ParticleKind } from "@/components/ui/cards/ink/utils/sky.ts";

/** Where the air and the water are, in cells. The Downloads river stage fits it as it is. */
export type DriftStage = {
	/** The sides of the current: how far the water carries what lands on it. */
	left: number;
	right: number;
	/** Where things start to fall, and the resting surface. */
	top: number;
	zero: number;
	/** Where the water turns solid. */
	deep: number;
};

type DriftFrame = {
	kind: ParticleKind;
	count: number;
	colors: ReadonlyArray<Rgb>;
	/** Seconds. Every pose is a pure function of it, so a held clock is a held picture. */
	time: number;
	stage: DriftStage;
	/** Column where the numbers start. Nothing drifts there. */
	quietFrom: number;
	/** The river's surface row, per column. */
	surface: Float32Array;
};

type FallingKind = "petal" | "leaf" | "snow";

/** Seconds from the sky to the next one, the share of it spent in the air, how far the wind carries it, and its size, all in cells. */
const FALL: Record<FallingKind, { period: [number, number]; air: number; wind: [number, number]; sway: number; size: [number, number] }> = {
	petal: { period: [15, 24], air: 0.6, wind: [14, 46], sway: 6, size: [1.9, 2.7] },
	leaf: { period: [14, 22], air: 0.58, wind: [10, 38], sway: 8, size: [3, 4.2] },
	snow: { period: [11, 22], air: 1, wind: [-4, 12], sway: 3, size: [0, 1.3] },
};

/** Cells over the scale's top where things start to fall: just under the header, so nothing crosses its text. */
const AIR = 8;

const TAU = Math.PI * 2;

/** Fills the cells of a small turned shape. `inside` gets the cell in the shape's own axes. */
function stamp(image: ImageData, x: number, y: number, reach: number, angle: number, color: Rgb, ink: number, inside: (u: number, v: number) => boolean): void {
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	const r = Math.ceil(reach);
	for (let dy = -r; dy <= r; dy++) {
		for (let dx = -r; dx <= r; dx++) {
			const cx = Math.round(x) + dx;
			const cy = Math.round(y) + dy;
			if (inside(dx * cos + dy * sin, dy * cos - dx * sin) && ink > ditherAt(cx, cy)) layCell(image, cx, cy, color, 255);
		}
	}
}

/** A petal or leaf falls, lands and rides the current to the left with the line it landed on. Snow melts where it touches the water. */
function paintFalling(image: ImageData, kind: FallingKind, index: number, { colors, time, stage, quietFrom, surface }: DriftFrame): void {
	const { period, air, wind, sway, size } = FALL[kind];
	const seconds = lerp(period[0], period[1], scatter(index + 11));
	const turn = time / seconds + scatter(index + 53);
	const u = turn - Math.floor(turn);
	// A new place every time round.
	const seed = index * 7 + Math.floor(turn) * 131;
	const carried = lerp(wind[0], wind[1], scatter(seed + 5));
	// It ends left of the numbers: a dot beside "0.0" reads as a digit.
	const start = scatter(seed) * (Math.min(image.width, quietFrom) - Math.max(0, carried) - sway * 2);

	const fall = Math.min(1, u / air);
	const afloat = Math.max(0, u - air) * seconds;
	const swing = Math.sin(TAU * (1.5 + 1.5 * scatter(seed + 3)) * fall + index);
	const current = (stage.right - stage.left) / 60;
	const x = start + carried * fall + sway * swing - current * afloat;
	const column = Math.round(x);
	if (column < 0 || column >= image.width) return;

	const top = stage.top - AIR;
	const y = top + ((surface[column] ?? stage.zero) - 1 - top) * fall;
	const color = colors[index % colors.length] ?? [255, 255, 255];
	const ink = Math.min(1, u / 0.06, (1 - u) / 0.1);
	const reach = lerp(size[0], size[1], scatter(index + 29));
	if (kind === "snow") {
		const flake = reach > 1 ? 1 : 0;
		for (let d = -flake; d <= flake; d++) {
			layCell(image, column + d, Math.round(y), color, 210 * ink);
			layCell(image, column, Math.round(y) + d, color, 210 * ink);
		}
		return;
	}

	const landed = afloat > 0;
	const angle = landed ? 0 : index + swing * 0.8 + fall * TAU * (scatter(seed + 9) - 0.5) * 2;
	// Tumbling shows as the shape getting thinner and wider again. On the water it lies flat.
	const width = landed ? 0.34 : 0.38 + 0.3 * Math.abs(Math.cos(fall * 14 + index));
	if (kind === "petal") stamp(image, x, y, reach, angle, color, ink, (a, b) => (a / reach) ** 2 + (b / (reach * width)) ** 2 <= 1);
	// A ginkgo leaf: a fan with a notch, on a stem.
	else if (landed) stamp(image, x, y, reach, 0, color, ink, (a, b) => Math.abs(a) <= reach && b <= 0 && b > -1.5 + Math.abs(a) / reach);
	else
		stamp(image, x, y, reach, angle, color, ink, (a, b) => {
			const along = a + reach * 0.5;
			if (Math.abs(b) < 0.5 && along < 0) return true;
			const off = Math.abs(b) / Math.max(0.1, along);
			return along > 0 && Math.hypot(along, b) <= reach * 1.45 && off < width * 2.4 && (off > 0.16 || along < reach);
		});
}

/** A firefly wanders over the water, breathing light, and the water answers with a short dash. */
function paintFirefly(image: ImageData, index: number, { colors, time, stage, quietFrom }: DriftFrame): void {
	const period = lerp(9, 16, scatter(index + 11));
	const x = scatter(index + 3) * Math.min(image.width, quietFrom) + 12 * Math.sin((TAU * time) / period + index) + 5 * Math.sin(time * 0.6 + index * 2);
	const y = lerp(stage.top + 8, stage.zero - 5, scatter(index + 19)) + 6 * Math.sin((TAU * time) / (period * 0.8) + index * 3);
	const glow = (0.5 + 0.5 * Math.sin((TAU * time) / (period * 0.5) + index * 5)) ** 2;
	const color = colors[index % colors.length] ?? [255, 255, 255];
	const column = Math.round(x);
	const row = Math.round(y);
	for (let dy = -6; dy <= 6; dy++) {
		for (let dx = -6; dx <= 6; dx++) {
			const halo = (1 - Math.hypot(dx, dy) / 6.5) * glow;
			if (halo > 0.15 && halo * 0.9 > ditherAt(column + dx, row + dy)) layCell(image, column + dx, row + dy, color, 120);
		}
	}
	for (const [dx, dy] of [
		[0, 0],
		[1, 0],
		[0, 1],
		[1, 1],
	] as const)
		layCell(image, column + dx, row + dy, color, 70 + 185 * glow);
	if (glow < 0.3) return;
	const mirror = Math.round(stage.zero + 4 + (stage.zero - y) * 0.35);
	for (let dx = -1; dx <= 2; dx++) layCell(image, column + dx, mirror, color, 150 * glow);
}

/** Sunlight catching a ripple: a small cross that opens and closes. Only under zero, off the data. */
function paintGlint(image: ImageData, index: number, { colors, time, stage }: DriftFrame): void {
	const turn = time / lerp(3, 6, scatter(index + 11)) + scatter(index + 53);
	const spark = Math.sin(Math.PI * (turn - Math.floor(turn))) ** 4;
	const seed = index * 7 + Math.floor(turn) * 131;
	const x = Math.round(scatter(seed) * image.width);
	const y = Math.round(lerp(stage.zero + 3, lerp(stage.zero, stage.deep, 0.5), scatter(seed + 5)));
	const color = colors[index % colors.length] ?? [255, 255, 255];
	const arm = Math.round(spark * 3);
	for (let d = -arm; d <= arm; d++) {
		layCell(image, x + d, y, color, 230);
		if (Math.abs(d) < arm) layCell(image, x, y + d, color, 230);
	}
}

/**
 * Paints what the season sets adrift over the river: petals in spring, ginkgo leaves in autumn, snow in winter, fireflies on summer evenings and
 * glints on summer days.
 *
 * Trap: paint it after the river, with the surface that `paintRiver` returned, or the petals land in the air.
 */
export function paintDrift(image: ImageData, frame: DriftFrame): void {
	for (let index = 0; index < frame.count; index++) {
		if (frame.kind === "firefly") paintFirefly(image, index, frame);
		else if (frame.kind === "glint") paintGlint(image, index, frame);
		else paintFalling(image, frame.kind, index, frame);
	}
}
