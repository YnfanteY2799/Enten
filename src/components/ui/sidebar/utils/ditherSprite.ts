import { cellDevicePx, ditherImage } from "../../animated/backgrounds/seasonal/utils/dither.ts";

/**
 * Turns a small inline SVG into a dithered sprite, the same 2px Bayer look as the sidebar scenes, for the pill crest.
 *
 * The SVG is serialised with its `var(--…)` colours resolved, drawn into a canvas at one pixel per cell, shaded
 * (lighter top, darker foot, so flat fills break into dot bands) and dithered. Sprites are cached by their markup,
 * which already holds the size and colours, so a crest arriving on a new row reuses them.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_SPRITES = 160;
const sprites = new Map<string, HTMLCanvasElement>();

/** CSS pixels per dither cell on this screen. */
export function cellCss(): number {
	const dpr = window.devicePixelRatio || 1;
	return cellDevicePx(dpr) / dpr;
}

function remember(key: string, sprite: HTMLCanvasElement): void {
	if (sprites.size >= MAX_SPRITES) {
		const oldest = sprites.keys().next().value;
		if (oldest !== undefined) sprites.delete(oldest);
	}
	sprites.set(key, sprite);
}

function rasterize(markup: string, width: number, height: number, shade: boolean): Promise<HTMLCanvasElement | null> {
	return new Promise((resolve) => {
		const image = new Image();
		image.onload = (): void => {
			const canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;
			const ctx = canvas.getContext("2d", { willReadFrequently: true });
			if (!ctx) {
				resolve(null);
				return;
			}
			ctx.drawImage(image, 0, 0, width, height);
			if (shade) {
				const light = ctx.createLinearGradient(0, 0, 0, height);
				light.addColorStop(0, "rgba(255,255,255,0.2)");
				light.addColorStop(0.45, "rgba(255,255,255,0)");
				light.addColorStop(1, "rgba(0,0,0,0.26)");
				ctx.globalCompositeOperation = "source-atop";
				ctx.fillStyle = light;
				ctx.fillRect(0, 0, width, height);
				ctx.globalCompositeOperation = "source-over";
			}
			try {
				const pixels = ctx.getImageData(0, 0, width, height);
				ditherImage(pixels);
				ctx.putImageData(pixels, 0, 0);
				resolve(canvas);
			} catch {
				// A tainted canvas (an engine that treats SVG images as cross-origin): the caller shows the vector instead.
				resolve(null);
			}
		};
		image.onerror = (): void => resolve(null);
		image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
	});
}

/**
 * Paint `svg`, dithered, into `canvas`, sized to cover `host`. Resolves false when the browser will not rasterise it.
 * `host` is where the colours are read from and what the sprite is sized to; transforms on it do not matter.
 * Trap: a first paint waits on an image decode, so a later paint can finish first; `current` stops the older one writing over it.
 */
export async function paintDithered(
	svg: SVGSVGElement,
	host: HTMLElement,
	canvas: HTMLCanvasElement,
	shade: boolean,
	current: () => boolean,
): Promise<boolean> {
	const cell = cellCss();
	const width = Math.max(1, Math.round(host.clientWidth / cell));
	const height = Math.max(1, Math.round(host.clientHeight / cell));
	if (host.clientWidth === 0 || host.clientHeight === 0) return true;

	const styles = getComputedStyle(host);
	const copy = svg.cloneNode(true) as SVGSVGElement;
	copy.removeAttribute("class");
	copy.removeAttribute("style");
	copy.setAttribute("xmlns", SVG_NS);
	copy.setAttribute("width", String(width));
	copy.setAttribute("height", String(height));
	const markup = new XMLSerializer()
		.serializeToString(copy)
		.replace(/var\(--([\w-]+)\)/g, (_, name: string) => styles.getPropertyValue(`--${name}`).trim() || "#000");

	const key = `${shade ? "s" : "f"}${markup}`;
	let sprite = sprites.get(key) ?? null;
	if (!sprite) {
		sprite = await rasterize(markup, width, height, shade);
		if (!sprite) return false;
		remember(key, sprite);
	}
	if (!current()) return true;
	canvas.width = width;
	canvas.height = height;
	canvas.style.width = `${String(width * cell)}px`;
	canvas.style.height = `${String(height * cell)}px`;
	canvas.getContext("2d")?.drawImage(sprite, 0, 0);
	return true;
}

const themeListeners = new Set<() => void>();
let themeWatch: MutationObserver | null = null;

/** Called when light / dark or the palette changes, so sprites can re-read their colours. */
export function onThemeChange(listener: () => void): () => void {
	themeListeners.add(listener);
	if (!themeWatch) {
		themeWatch = new MutationObserver(() => {
			for (const each of themeListeners) each();
		});
		themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-palette"] });
	}
	return (): void => {
		themeListeners.delete(listener);
		if (themeListeners.size === 0) {
			themeWatch?.disconnect();
			themeWatch = null;
		}
	};
}

/** 4 × 4 ordered-dither ranks, for a wipe edge that breaks into the same dot pattern as the sprite. */
const WIPE_RANK = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** How deep the dotted edge of the wipe is, as a share of the diagonal. */
const WIPE_EDGE = 0.3;

/**
 * Reveal what is painted on `canvas` cell by cell, from the top-right corner to the bottom-left, the way a blade is drawn.
 * `startAt` is a `performance.now()` time; the canvas is cleared until then. Returns a cancel that leaves the sprite whole.
 * Trap: it repaints the small canvas every frame for `duration`, on the main thread; keep it to one short reveal.
 */
export function wipeIn(canvas: HTMLCanvasElement, startAt: number, duration: number): () => void {
	const ctx = canvas.getContext("2d");
	const { width, height } = canvas;
	if (!ctx || width === 0 || height === 0) return (): void => undefined;
	const whole = ctx.getImageData(0, 0, width, height);
	const frame = ctx.createImageData(width, height);
	let raf = 0;

	function tick(now: number): void {
		if (!ctx) return;
		const progress = Math.max(0, (now - startAt) / (duration * 1000));
		if (progress >= 1) {
			ctx.putImageData(whole, 0, 0);
			return;
		}
		const reach = progress * (1 + WIPE_EDGE);
		const from = whole.data;
		const to = frame.data;
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const i = (y * width + x) * 4;
				const along = ((width - 1 - x) / width + y / height) / 2;
				const shown = along + ((WIPE_RANK[(y & 3) * 4 + (x & 3)] ?? 0) / 16) * WIPE_EDGE < reach;
				to[i] = from[i] ?? 0;
				to[i + 1] = from[i + 1] ?? 0;
				to[i + 2] = from[i + 2] ?? 0;
				to[i + 3] = shown ? (from[i + 3] ?? 0) : 0;
			}
		}
		ctx.putImageData(frame, 0, 0);
		raf = requestAnimationFrame(tick);
	}

	ctx.clearRect(0, 0, width, height);
	raf = requestAnimationFrame(tick);
	return (): void => {
		cancelAnimationFrame(raf);
		ctx.putImageData(whole, 0, 0);
	};
}
