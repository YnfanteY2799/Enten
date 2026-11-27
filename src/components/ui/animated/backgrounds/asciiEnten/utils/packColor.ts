let scratch: CanvasRenderingContext2D | null = null;

/** Any CSS colour → an opaque RGBA pixel packed for a Uint32Array view of ImageData. Reuses one 1×1 canvas, since the atlas packs ~45 inks per build. */
export function packColor(css: string): number {
	if (!scratch) {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = 1;
		scratch = canvas.getContext("2d", { willReadFrequently: true })!;
	}
	scratch.fillStyle = "#000";
	scratch.fillRect(0, 0, 1, 1);
	scratch.fillStyle = css;
	scratch.fillRect(0, 0, 1, 1);
	const pixel = new Uint8ClampedArray(4);
	pixel.set(scratch.getImageData(0, 0, 1, 1).data);
	pixel[3] = 255;
	return new Uint32Array(pixel.buffer)[0];
}
