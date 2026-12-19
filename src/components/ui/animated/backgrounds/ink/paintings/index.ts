import { planStrokes, type StrokePlan } from "./strokes.ts";
import { autumnLeaves } from "./autumnLeaves.ts";
import { cypressTrees } from "./cypressTrees.ts";
import { plumBlossoms } from "./plumBlossoms.ts";
import { Brush, type Frame } from "./brush.ts";
import { mountFuji } from "./mountFuji.ts";
import { rngFrom } from "./noise.ts";

import type { Painting, PaintingId, Trace } from "./types.ts";

export type { Painting, PaintingId, Trace };

export const PAINTINGS: Readonly<Record<PaintingId, Painting>> = {
	"autumn-leaves": autumnLeaves,
	"plum-blossoms": plumBlossoms,
	"cypress-trees": cypressTrees,
	"mount-fuji": mountFuji,
};

/** Gallery order: Taikan, Kōrin, Tessai, Eitoku. */
export const PAINTING_IDS: ReadonlyArray<PaintingId> = ["autumn-leaves", "plum-blossoms", "mount-fuji", "cypress-trees"];

export type PaintResult = {
	id: PaintingId;
	width: number;
	height: number;
	/** RGBA rows top to bottom: RGB is the picture, A is when the pixel is painted on the 0..1 draw clock. */
	pixels: Uint8Array;
	traces: ReadonlyArray<Trace>;
	/** The finished picture alone, for the reduced-motion still. */
	canvas: HTMLCanvasElement;
};

export type PaintJob = {
	id: PaintingId;
	width: number;
	height: number;
	/** Runs layers until `budgetMs` is spent. Returns the result once every layer is down. */
	step: (budgetMs: number) => PaintResult | null;
};

/** Cover framing: fill the output, keep `focus` as close to centre as the crop allows. */
export function coverFrame(painting: Painting, outW: number, outH: number): Frame {
	const scale = Math.max(outW / painting.width, outH / painting.height);
	const clampOffset = (want: number, out: number, size: number): number => Math.min(0, Math.max(out - size * scale, want));
	return {
		scale,
		offsetX: clampOffset(outW / 2 - painting.focus[0] * scale, outW, painting.width),
		offsetY: clampOffset(outH / 2 - painting.focus[1] * scale, outH, painting.height),
		outW,
		outH,
	};
}

function canvas2d(w: number, h: number): CanvasRenderingContext2D | null {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	return canvas.getContext("2d", { willReadFrequently: true });
}

/** Paint a screen procedurally, a few layers per frame so the main thread never stalls. */
export function createPaintJob(id: PaintingId, width: number, height: number, seed = 1): PaintJob {
	const painting = PAINTINGS[id];
	const color = canvas2d(width, height);
	const order = canvas2d(width, height);
	let brush: Brush | null = null;
	let done: PaintResult | null = null;
	if (color && order) {
		order.fillStyle = "#000";
		order.fillRect(0, 0, width, height);
		brush = new Brush(color, order, rngFrom(seed * 7919 + id.length * 131), coverFrame(painting, width, height));
	}

	/** The whole paint as one resumable run: yields after each slice of a layer, and between merge bands. */
	function* run(c: CanvasRenderingContext2D, o: CanvasRenderingContext2D, b: Brush): Generator<void, PaintResult, void> {
		for (const layer of painting.layers) {
			c.save();
			o.save();
			b.begin(layer);
			const slices = layer.draw(b);
			if (slices) {
				for (const _ of slices) yield;
			}
			c.restore();
			o.restore();
			yield;
		}
		const pixels = new Uint8Array(width * height * 4);
		const band = Math.max(1, Math.floor(262144 / width));
		for (let y = 0; y < height; y += band) {
			const rows = Math.min(band, height - y);
			const rgb = c.getImageData(0, y, width, rows).data;
			const when = o.getImageData(0, y, width, rows).data;
			const base = y * width * 4;
			for (let i = 0; i < rgb.length; i += 4) {
				pixels[base + i] = rgb[i] ?? 0;
				pixels[base + i + 1] = rgb[i + 1] ?? 0;
				pixels[base + i + 2] = rgb[i + 2] ?? 0;
				pixels[base + i + 3] = when[i] ?? 0;
			}
			yield;
		}
		return { id, width, height, pixels, traces: b.traces, canvas: c.canvas };
	}

	const runner = color && order && brush ? run(color, order, brush) : null;

	return {
		id,
		width,
		height,
		step: (budgetMs) => {
			if (done) return done;
			if (!runner) return null;
			const start = performance.now();
			for (;;) {
				const next = runner.next();
				if (next.done) {
					done = next.value;
					return done;
				}
				if (performance.now() - start > budgetMs) return null;
			}
		},
	};
}

export type StrokeResult = {
	id: PaintingId;
	width: number;
	height: number;
	/** Ordered brush strokes the fluid replays, in uv of a `width` x `height` screen. */
	plan: StrokePlan;
};

export type StrokeJob = {
	id: PaintingId;
	width: number;
	height: number;
	/** Paints the study in code, then plans its brush strokes, until `budgetMs` is spent. Returns the plan once done. */
	step: (budgetMs: number) => StrokeResult | null;
};

/** Paint the study off-screen, then turn it into brush strokes for the fluid. Nothing of the study is shown directly. */
export function createStrokeJob(id: PaintingId, width: number, height: number, seed = 1): StrokeJob {
	const paint = createPaintJob(id, width, height, seed);
	let planner: Generator<void, StrokePlan, void> | null = null;
	let done: StrokeResult | null = null;
	return {
		id,
		width,
		height,
		step: (budgetMs) => {
			if (done) return done;
			const start = performance.now();
			if (!planner) {
				const study = paint.step(budgetMs);
				if (!study) return null;
				planner = planStrokes(study.pixels, width, height, seed);
			}
			while (performance.now() - start < budgetMs) {
				const next = planner.next();
				if (next.done) {
					done = { id, width, height, plan: next.value };
					return done;
				}
			}
			return null;
		},
	};
}
