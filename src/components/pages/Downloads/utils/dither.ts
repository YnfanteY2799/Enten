export type Rgb = readonly [r: number, g: number, b: number];

/** 8 × 8 Bayer matrix, as thresholds between 0 and 1. */
const BAYER_8: ReadonlyArray<number> = bayer(8).map((order) => (order + 0.5) / 64);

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

/** How strong the ink has to be for this cell to take it, 0 to 1. The matrix stands still, whatever moves through it. */
export function ditherAt(x: number, y: number): number {
	return BAYER_8[(y & 7) * 8 + (x & 7)] ?? 0.5;
}

export function putCell(image: ImageData, x: number, y: number, [r, g, b]: Rgb, alpha: number): void {
	if (x < 0 || x >= image.width || y < 0 || y >= image.height) return;
	const i = (y * image.width + x) * 4;
	image.data[i] = r;
	image.data[i + 1] = g;
	image.data[i + 2] = b;
	image.data[i + 3] = alpha;
}

/** Like `putCell`, but a fainter cell never replaces a stronger one: something fading out must not cut a hole in what it lies on. */
export function layCell(image: ImageData, x: number, y: number, color: Rgb, alpha: number): void {
	if (x < 0 || x >= image.width || y < 0 || y >= image.height) return;
	if (alpha >= (image.data[(y * image.width + x) * 4 + 3] ?? 0)) putCell(image, x, y, color, alpha);
}

/** A number from 0 to 1 that only depends on its seed. */
export function scatter(seed: number): number {
	const value = Math.sin(seed * 127.1) * 43_758.5453;
	return value - Math.floor(value);
}

/** 0 at `from`, 1 at `to`, eased at both ends. */
export function smoothstep(from: number, to: number, value: number): number {
	const k = Math.min(1, Math.max(0, (value - from) / (to - from)));
	return k * k * (3 - 2 * k);
}
