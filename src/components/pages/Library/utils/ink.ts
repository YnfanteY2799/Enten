/** What to read of a picture: how many cells of it, and how high its middle is, 0 (top) to 1. */
export type InkCut = { src: string; cols: number; rows: number; focus?: number };

/** More than this and the oldest prints are drawn again when they come back. About 10 KB each. */
const MOST_KEPT = 700;
const prints = new Map<string, Promise<Uint8Array | null>>();

/**
 * A picture whose pixels may be read.
 *
 * Trap: AniList only allows that when it is asked for it, and the copy the page already has was not. `?ink=1` is a copy of its own.
 */
export function loadReadable(src: string): Promise<HTMLImageElement | null> {
	return new Promise((resolve) => {
		const picture = new Image();
		picture.crossOrigin = "anonymous";
		picture.referrerPolicy = "no-referrer";
		picture.onload = (): void => resolve(picture);
		picture.onerror = (): void => resolve(null);
		picture.src = src.startsWith("http") ? `${src}${src.includes("?") ? "&" : "?"}ink=1` : src;
	});
}

/** The darkest and the lightest 4 % become black and white, so a grey cover prints too. */
function stretched(light: Uint8Array): Uint8Array {
	const sorted = Uint8Array.from(light).sort();
	const low = sorted[Math.floor(sorted.length * 0.04)] ?? 0;
	const high = sorted[Math.floor(sorted.length * 0.96)] ?? 255;
	return light.map((value) => Math.min(255, Math.max(0, ((value - low) / (high - low || 1)) * 255)));
}

async function read({ src, cols, rows, focus = 0.25 }: InkCut): Promise<Uint8Array | null> {
	const picture = await loadReadable(src);
	if (!picture) return null;
	const canvas = new OffscreenCanvas(cols, rows);
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return null;
	const scale = Math.max(cols / picture.width, rows / picture.height);
	const [wide, high] = [picture.width * scale, picture.height * scale];
	ctx.drawImage(picture, (cols - wide) / 2, (rows - high) * focus, wide, high);
	try {
		const { data } = ctx.getImageData(0, 0, cols, rows);
		return stretched(
			Uint8Array.from({ length: cols * rows }, (_, i) => (data[i * 4] ?? 0) * 0.3 + (data[i * 4 + 1] ?? 0) * 0.59 + (data[i * 4 + 2] ?? 0) * 0.11),
		);
	} catch {
		return null;
	}
}

/**
 * How light each cell of a picture is, 0 to 255, kept once it was read. `null` when the picture cannot be read.
 *
 * @example
 * ```ts
 * const light = await lightOf({ src: item.cover, cols: 84, rows: 126 });
 * ```
 */
export function lightOf(cut: InkCut): Promise<Uint8Array | null> {
	const key = `${cut.src} ${cut.cols}x${cut.rows}`;
	const kept = prints.get(key);
	if (kept) return kept;
	const [oldest] = prints.keys();
	if (prints.size >= MOST_KEPT && oldest !== undefined) prints.delete(oldest);
	const print = read(cut);
	prints.set(key, print);
	// Offline now is not offline for good.
	void print.then((light) => light === null && prints.delete(key));
	return print;
}
