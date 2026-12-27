import { ditherAt, putCell, scatter, smoothstep, type Rgb } from "@/components/ui/dither/dither.ts";
import { drawnProgress } from "./shelf.ts";

import type { LibraryItem } from "@/api/Library/index.ts";

/** The size of a cell, in pixels, and the row the water starts on. The columns stand `FOOT` rows under it. */
export const STAGE = { cell: 3, water: 110, foot: 27, left: 13, high: 20 } as const;
/** How much of the width the picture takes, from the right. */
export const PICTURE = 0.66;

export type StageColumn = { along: number; lit: boolean };

type StageFrame = {
	/** The picture, cell by cell, and the one it takes the place of. */
	light: Uint8Array | null;
	before: Uint8Array | null;
	/** How far the new one has come through, 0 to 1. */
	mix: number;
	/** The picture's width, in cells. */
	wide: number;
	columns: ReadonlyArray<StageColumn>;
	dark: boolean;
	ink: Rgb;
	/** The column that is lit. */
	front: Rgb;
	/** Seconds. */
	time: number;
};

/** Every series as a column, the furthest first. With more than fit, one stands for several: as tall as they are on average. */
export function columnsOf(items: ReadonlyArray<LibraryItem>, shown: number | null, cols: number): ReadonlyArray<StageColumn> {
	const all = items.map((item) => ({ along: drawnProgress(item), lit: item.seriesId === shown })).sort((a, b) => b.along - a.along);
	const room = Math.max(1, Math.floor((cols - STAGE.left * 2) / 3));
	const each = Math.ceil(all.length / room);
	if (each <= 1) return all;
	return Array.from({ length: Math.ceil(all.length / each) }, (_, index) => {
		const some = all.slice(index * each, (index + 1) * each);
		return { along: some.reduce((sum, { along }) => sum + along, 0) / some.length, lit: some.some(({ lit }) => lit) };
	});
}

/** How much ink a cell of the picture takes, 0 to 1. A new picture comes through the old one grain by grain. */
function inkAt({ light, before, mix, wide, dark }: StageFrame, x: number, y: number): number {
	const from = mix < 1 && scatter(y * wide + x) > mix ? before : light;
	if (!from) return 0;
	const value = (from[y * wide + x] ?? 0) / 255;
	return dark ? value : 1 - value;
}

function paintAir(image: ImageData, frame: StageFrame): void {
	const { wide, ink } = frame;
	const start = image.width - wide;
	for (let y = 0; y < STAGE.water; y++) {
		for (let x = start; x < image.width; x++) {
			// It comes out of the paper on the left, and gives way to the picture's own colours on the right.
			const along = (x - start) / wide + (scatter(y * image.width + x) - 0.5) * 0.16;
			const fade = smoothstep(0.08, 0.42, along) * (1 - smoothstep(0.36, 0.76, along));
			if (fade > 0 && inkAt(frame, x - start, y) * fade * 0.95 > ditherAt(x, y)) putCell(image, x, y, ink, 230);
		}
	}
}

function paintWater(image: ImageData, frame: StageFrame): void {
	const { wide, ink, time } = frame;
	const start = image.width - wide;
	for (let y = STAGE.water; y < image.height; y++) {
		const deep = (y - STAGE.water) / (image.height - STAGE.water);
		const mirrored = STAGE.water - 1 - Math.round((y - STAGE.water) * 1.7);
		const sway = Math.round(Math.sin(y * 0.9 + time * 1.3) * (1 + deep * 4));
		for (let x = 0; x < image.width; x++) {
			const at = x - start + sway;
			const seen = at > 0 && at < wide && mirrored > 0 ? inkAt(frame, at, mirrored) * 0.62 * (1 - deep) * Math.min(1, at / wide / 0.3) : 0;
			const ripple = 0.1 + 0.1 * Math.sin(x * 0.07 + y * 1.4 + time) * Math.sin(y * 0.5 - time * 0.7);
			if (Math.max(seen, ripple) > ditherAt(x, y)) putCell(image, x, y, ink, 120);
		}
	}
}

/** The series in the water, each as tall as it is far along, with its reflection. */
function paintColumns(image: ImageData, { columns, ink, front, time }: StageFrame): void {
	const wide = Math.max(2, Math.min(7, Math.floor((image.width - STAGE.left * 2) / Math.max(1, columns.length)) - 1));
	const foot = STAGE.water + STAGE.foot;
	for (const [index, { along, lit }] of columns.entries()) {
		const tall = Math.max(1, Math.round(along * STAGE.high));
		const left = STAGE.left + index * (wide + 1);
		const color = lit ? front : ink;
		for (let x = left; x < left + wide; x++) for (let y = foot - tall; y < foot; y++) putCell(image, x, y, color, lit ? 255 : 217);
		for (let row = 0; row < tall * 0.5; row += 2) {
			const sway = Math.round(Math.sin(row + time * 2));
			for (let x = left + sway; x < left + sway + wide; x++) putCell(image, x, foot + 1 + row, color, 64);
		}
	}
}

/** Paints one frame of the stage: the picture in ink, upside down in the water, and every series standing in it. */
export function paintStage(image: ImageData, frame: StageFrame): void {
	image.data.fill(0);
	paintAir(image, frame);
	paintWater(image, frame);
	paintColumns(image, frame);
}
