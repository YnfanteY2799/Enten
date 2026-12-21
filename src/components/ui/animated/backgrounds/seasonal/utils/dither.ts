/**
 * Ordered dithering for the sidebar scenes: every frame is painted at one sample per cell, then each cell's brightness
 * and opacity are snapped to a few levels through a fixed 8 × 8 Bayer matrix, so gradients, glows and soft edges turn
 * into dot patterns.
 *
 * Brightness, not each channel: snapping red, green and blue apart sprinkles off-hue specks into mixed colours (green
 * dots on a brown record). Scaling the whole colour keeps every dot the hue of the art it belongs to.
 *
 * The matrix does not move with the art: a petal drifting through a glow passes over the same dots, it does not shimmer.
 */

/** Cell edge in CSS pixels to aim for; the real cell is a whole number of device pixels. */
export const DITHER_CELL_CSS = 2;

/** Brightness levels, and alpha levels. Fewer is chunkier. */
const VALUE_LEVELS = 6;
const ALPHA_LEVELS = 4;

/** Cells fainter than this go clear instead of dithering into dots: the quiet lane under the labels stays quiet. */
const ALPHA_FLOOR = 48;

const BAYER_8: Float32Array = Float32Array.from(bayer(8), (order) => (order + 0.5) / 64);

function bayer(size: number): Array<number> {
	if (size === 1) return [0];
	const half = size / 2;
	const inner = bayer(half);
	const offsets = [0, 2, 3, 1];
	return Array.from({ length: size * size }, (_, index) => {
		const x = index % size;
		const y = Math.floor(index / size);
		const quadrant = (y >= half ? 2 : 0) + (x >= half ? 1 : 0);
		return 4 * (inner[(y % half) * half + (x % half)] ?? 0) + (offsets[quadrant] ?? 0);
	});
}

/** Device pixels per cell for this screen: about `DITHER_CELL_CSS`, never under 2, always whole so the dots stay square. */
export function cellDevicePx(dpr: number): number {
	return Math.max(2, Math.round(DITHER_CELL_CSS * dpr));
}

/**
 * Dither `image` in place.
 * Trap: alpha is dithered too, so a scene fading out behind the labels breaks into sparse dots rather than a
 * smooth wash. Its lowest step is a third; anything under `ALPHA_FLOOR` is dropped, so the faint end of a fade
 * leaves no stray dots behind the labels.
 */
export function ditherImage(image: ImageData): void {
	const data = image.data;
	const width = image.width;
	const toValue = (VALUE_LEVELS - 1) / 255;
	const fromValue = 255 / (VALUE_LEVELS - 1);
	const toAlpha = (ALPHA_LEVELS - 1) / 255;
	const fromAlpha = 255 / (ALPHA_LEVELS - 1);
	for (let y = 0; y < image.height; y++) {
		const row = (y & 7) * 8;
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4;
			const a = data[i + 3] ?? 0;
			if (a < ALPHA_FLOOR) {
				data[i + 3] = 0;
				continue;
			}
			const threshold = BAYER_8[row + (x & 7)] ?? 0.5;
			const alpha = Math.floor(a * toAlpha + threshold) * fromAlpha;
			data[i + 3] = alpha;
			if (alpha === 0) continue;
			const r = data[i] ?? 0;
			const g = data[i + 1] ?? 0;
			const b = data[i + 2] ?? 0;
			const value = Math.max(r, g, b);
			if (value === 0) continue;
			// Clamped arrays round and clip on write, so a gain over 1 cannot wrap.
			const gain = (Math.floor(value * toValue + threshold) * fromValue) / value;
			data[i] = r * gain;
			data[i + 1] = g * gain;
			data[i + 2] = b * gain;
		}
	}
}
