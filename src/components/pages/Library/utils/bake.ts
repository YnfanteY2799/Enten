/** As wide as a cover is on a large card, near enough: it is under water. */
const SIZE = { width: 220, height: 330 } as const;
const STEP = 2;

/**
 * Draws a cover as it looks under water: paler, darker, and broken by the ripples. Once: what moves later is the whole picture.
 *
 * Why not an SVG filter: it is worked out again for every frame that moves.
 */
export function bakeWater(canvas: HTMLCanvasElement, picture: HTMLImageElement): void {
	const { width, height } = SIZE;
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const scale = Math.max(width / picture.naturalWidth, height / picture.naturalHeight) * 1.1;
	const [wide, high] = [width / scale, height / scale];
	const [left, top] = [(picture.naturalWidth - wide) / 2, (picture.naturalHeight - high) * 0.25];
	// In its colours first, and once: a filter on every line is worked out for every line.
	const under = new OffscreenCanvas(width, height);
	const wet = under.getContext("2d");
	if (!wet) return;
	wet.filter = "saturate(0.55) brightness(0.62)";
	wet.drawImage(picture, left, top, wide, high, 0, 0, width, height);
	for (let y = 0; y < height; y += STEP) {
		const shift = Math.sin(y * 0.11) * 4 + Math.sin(y * 0.29 + 1.7) * 2.6 + Math.sin(y * 0.043) * 5;
		// Drawn a little larger than it is, so a shifted line has no gap at its side.
		ctx.drawImage(under, 0, y, width, STEP, shift - 12, y, width + 24, STEP);
	}
}
