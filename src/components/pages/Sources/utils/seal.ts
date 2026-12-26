import { ditherAt, putCell, scatter, type Rgb } from "@/components/ui/dither/dither.ts";

type SealFrame = {
	ink: Rgb;
	/** Share of its checks the source answered, 0 to 1; `null` before its first check (a fresh stamp). */
	answered: number | null;
	/** A rested source keeps only a faint outline of its seal. */
	resting: boolean;
	/** Any number that tells sources apart, so each seal wears in its own place. */
	seed: number;
	/** A small seal: a thinner frame and a clear field, or its letters drown in the ink. */
	small?: boolean;
};

/** Corner radius of the seal, in cells. */
const CORNER = 5;
/** Thickness of the seal's frame, in cells. */
const FRAME = 2.2;
const SMALL_FRAME = 1.4;
/** How much of the seal's field takes the ink. The letters stand on it, so it stays faint. */
const FIELD = 0.12;

/** Signed distance from a cell's centre to the edge of a rounded square `size` cells wide: negative inside. */
function edgeDistance(x: number, y: number, size: number): number {
	const half = size / 2;
	const qx = Math.abs(x + 0.5 - half) - (half - CORNER);
	const qy = Math.abs(y + 0.5 - half) - (half - CORNER);
	return Math.min(Math.max(qx, qy), 0) + Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - CORNER;
}

/**
 * A source's tile as a seal stamped in dithered ink: a thick rounded frame and a faint field for its two letters. The stamp wears as the
 * source stops answering: the fewer checks it answered, the more of the frame is missing, from its lower right corner up.
 *
 * Why worn and not recoloured: the colour already says the health; the wear says how long it has been going on, the way a stamp runs dry.
 *
 * @example
 * ```ts
 * paintSeal(image, { ink, answered: 0.4, resting: false, seed: 17 });
 * ```
 */
export function paintSeal(image: ImageData, { ink, answered, resting, seed, small = false }: SealFrame): void {
	const { width: size } = image;
	const health = answered ?? 1;
	const thickness = small ? SMALL_FRAME : FRAME;

	image.data.fill(0);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const depth = -edgeDistance(x, y, size);
			if (depth <= 0) continue;

			const frame = depth < thickness;
			if (resting) {
				if (frame && ditherAt(x, y) < 0.55) putCell(image, x, y, ink, 120);
				continue;
			}

			// Wear gathers towards the lower right corner and grows as the answers dry up.
			const corner = (x + y) / (2 * size);
			const keep = 0.98 - (1 - health) * (0.35 + 0.65 * corner);
			if (scatter(seed * 0.173 + x * 7.31 + y * 13.7) > keep) continue;

			if (frame) {
				if (ditherAt(x, y) < 0.94) putCell(image, x, y, ink, 255);
			} else if (!small && ditherAt(x, y) < FIELD) {
				putCell(image, x, y, ink, 150);
			}
		}
	}
}

/** A small number from a source id, for `seed`. */
export function sealSeed(id: string): number {
	let hash = 0;
	for (let index = 0; index < id.length; index++) hash = (hash * 31 + id.charCodeAt(index)) % 9973;
	return hash;
}
