import { createPaintJob, type PaintJob } from "./index.ts";

import type { PaintingId } from "./types.ts";

/** Darkening laid over a painting so copy above it stays readable. */
export type Backdrop = { strength: number; color: readonly [number, number, number] };

/**
 * Reduced motion: paint one screen into a 2D canvas and leave it there. Repaints on resize.
 * Returns a dispose function.
 */
export function mountStill(
	canvas: HTMLCanvasElement,
	getId: () => PaintingId | undefined,
	getBackdrop: () => Backdrop = () => ({ strength: 0, color: [0, 0, 0] }),
): () => void {
	const ctx = canvas.getContext("2d");
	if (!ctx) return () => {};
	const context = ctx;
	let raf = 0;
	let job: PaintJob | null = null;
	let painted = "";

	function start(): void {
		const id = getId();
		const rect = canvas.getBoundingClientRect();
		if (!id || rect.width < 2 || rect.height < 2) return;
		const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
		const w = Math.round(rect.width * dpr);
		const h = Math.round(rect.height * dpr);
		const bd = getBackdrop();
		const key = `${id}:${w}x${h}:${bd.strength}:${bd.color.join(",")}`;
		if (key === painted) return;
		painted = key;
		const k = Math.min(1, 1600 / Math.max(w, h));
		job = createPaintJob(id, Math.max(16, Math.round(w * k)), Math.max(16, Math.round(h * k)));
		cancelAnimationFrame(raf);
		raf = requestAnimationFrame(() => tick(w, h));
	}

	function tick(w: number, h: number): void {
		if (!job) return;
		const result = job.step(8);
		if (!result) {
			raf = requestAnimationFrame(() => tick(w, h));
			return;
		}
		job = null;
		canvas.width = w;
		canvas.height = h;
		context.drawImage(result.canvas, 0, 0, w, h);
		const { strength, color } = getBackdrop();
		if (strength > 0) {
			const rgb = color.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255)).join(",");
			context.save();
			context.translate(w / 2, h / 2);
			context.scale(w / 2, h / 2);
			const g = context.createRadialGradient(0, 0, 0, 0, 0, 1.15);
			g.addColorStop(0, "rgba(" + rgb + "," + Math.min(1, strength * 1.18) + ")");
			g.addColorStop(0.55, "rgba(" + rgb + "," + Math.min(1, strength) + ")");
			g.addColorStop(1, "rgba(" + rgb + "," + Math.min(1, strength * 0.8) + ")");
			context.fillStyle = g;
			context.fillRect(-1, -1, 2, 2);
			context.restore();
		}
	}

	const observer = new ResizeObserver(() => start());
	observer.observe(canvas);
	start();

	return () => {
		cancelAnimationFrame(raf);
		observer.disconnect();
		job = null;
	};
}
