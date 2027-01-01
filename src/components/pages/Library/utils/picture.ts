/** A cover is drawn at most this large, two to three. As `series_cover_set` takes it. */
const WIDE = 600;
const HIGH = 900;
const MOST_BYTES = 400 * 1024;
/** Larger than any picture somebody would pick for a cover, and small enough to open. */
const MOST_FILE = 60 * 1024 * 1024;

/** What the webviews can open. No SVG: it can hold more than a picture. */
export const PICTURE_KINDS = ["jpg", "jpeg", "png", "webp", "avif", "gif", "bmp"] as const;

/**
 * How a picture lies in the frame. `zoom` 1 just fills it. `x` and `y` share out what sticks out, from 0 (all of it on the right, or below) to 1,
 * as `object-position` does, so no value leaves a gap.
 */
export type Placing = { x: number; y: number; zoom: number };

export const MOST_ZOOM = 4;

/** `url` shows it before it is saved. */
export type OwnCover = { image: string; url: string; color: string };

export type Box = { left: number; top: number; width: number; height: number };

/** Where a picture of `width` × `height` lies in a frame of `wide` × `high`. */
export function boxIn(width: number, height: number, wide: number, high: number, { x, y, zoom }: Placing): Box {
	const scale = Math.max(wide / width, high / height) * zoom;
	const [w, h] = [width * scale, height * scale];
	return { left: (wide - w) * x, top: (high - h) * y, width: w, height: h };
}

/** Moved by this many pixels of the frame. */
export function moved(place: Placing, box: Box, wide: number, high: number, dx: number, dy: number): Placing {
	const part = (at: number, by: number, room: number): number => (room < 0.5 ? at : Math.min(1, Math.max(0, at - by / room)));
	return { ...place, x: part(place.x, dx, box.width - wide), y: part(place.y, dy, box.height - high) };
}

/**
 * Opens a picture file. `null` when it is not one.
 *
 * Trap: its address is let go of once it is decoded. Show the element itself, its `src` does not load again.
 */
export async function openPicture(file: File): Promise<HTMLImageElement | null> {
	if (file.size > MOST_FILE || file.type === "image/svg+xml") return null;
	const picture = new Image();
	const url = URL.createObjectURL(file);
	picture.src = url;
	// It fails when this is not a picture, or not one this webview knows.
	const opened = await picture.decode().then(
		() => true,
		() => false,
	);
	URL.revokeObjectURL(url);
	return opened && picture.naturalWidth > 0 && picture.naturalHeight > 0 ? picture : null;
}

/** The colour of a picture: its middle, where strong colours count for more than grey ones. */
function colorOf(picture: OffscreenCanvas): string {
	const small = new OffscreenCanvas(20, 30);
	const ctx = small.getContext("2d", { willReadFrequently: true });
	if (!ctx) return "#808080";
	ctx.drawImage(picture, 0, 0, 20, 30);
	const { data } = ctx.getImageData(0, 0, 20, 30);
	const sum = [0, 0, 0];
	let all = 0;
	for (let at = 0; at < data.length; at += 4) {
		const one = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
		const weight = 8 + Math.max(...one) - Math.min(...one);
		for (const [index, value] of one.entries()) sum[index] = (sum[index] ?? 0) + value * weight;
		all += weight;
	}
	return `#${sum
		.map((value) =>
			Math.round(value / all)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
}

function base64Of(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = (): void => resolve(String(reader.result).split(",")[1] ?? "");
		reader.onerror = (): void => reject(reader.error ?? new Error("read"));
		reader.readAsDataURL(blob);
	});
}

/**
 * Cuts the frame out of a picture, as a JPEG that `series_cover_set` takes. A small picture is not blown up.
 *
 * @example
 * ```ts
 * const cover = await cutCover(picture, { x: 0.5, y: 0.25, zoom: 1 });
 * ```
 */
export async function cutCover(picture: HTMLImageElement, place: Placing): Promise<OwnCover> {
	const { naturalWidth: width, naturalHeight: height } = picture;
	const real = 1 / (Math.max(2 / width, 3 / height) * place.zoom);
	const wide = Math.min(WIDE, Math.max(2, Math.round(2 * real)));
	const high = Math.min(HIGH, Math.round(wide * 1.5));
	const canvas = new OffscreenCanvas(wide, high);
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("canvas");
	// A JPEG has no see-through parts: they would turn black.
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, wide, high);
	ctx.imageSmoothingQuality = "high";
	const box = boxIn(width, height, wide, high, place);
	ctx.drawImage(picture, box.left, box.top, box.width, box.height);
	let blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
	for (const quality of [0.8, 0.65, 0.5, 0.3]) {
		if (blob.size <= MOST_BYTES) break;
		blob = await canvas.convertToBlob({ type: "image/jpeg", quality });
	}
	const image = await base64Of(blob);
	return { image, url: `data:image/jpeg;base64,${image}`, color: colorOf(canvas) };
}
