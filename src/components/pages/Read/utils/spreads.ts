import type { ReaderPrefs } from "@/stores/settingsStore.ts";
import type { ReaderPage } from "@/api/Reader/index.ts";

export type Size = { width: number; height: number };

/** Between two pages that stand side by side. */
export const SPREAD_GAP = 6;
/** Two pages are only shown when each stays this large next to one alone, and this wide. */
const KEEPS = 0.85;
const LEAST_WIDTH = 360;
/** Decoded pictures take four bytes for each pixel: about 300 MB. */
export const MOST_PIXELS = 75_000_000;
/** Ready ahead of the page that is read, and behind it. */
const AHEAD = 3;
const BEHIND = 1;

/** A page as most are, for one whose size nobody knows yet. */
const USUAL: Size = { width: 1000, height: 1500 };

export function sizeOf(page: ReaderPage | undefined): Size {
	return page?.width && page.height ? { width: page.width, height: page.height } : USUAL;
}

function isWide(page: ReaderPage | undefined): boolean {
	const { width, height } = sizeOf(page);
	return width > height;
}

/**
 * Which pages stand together, in the order they are read. A wide page is two already, so it is alone.
 *
 * @example
 * ```ts
 * spreadsOf(pages, true, true); // [[0], [1, 2], [3], [4, 5]]
 * ```
 */
export function spreadsOf(pages: ReadonlyArray<ReaderPage>, double: boolean, firstAlone: boolean): Array<Array<number>> {
	if (!double) return pages.map((_, index) => [index]);
	const spreads: Array<Array<number>> = [];
	let at = 0;
	while (at < pages.length) {
		const alone = (at === 0 && firstAlone) || at + 1 >= pages.length || isWide(pages[at]) || isWide(pages[at + 1]);
		spreads.push(alone ? [at] : [at, at + 1]);
		at += alone ? 1 : 2;
	}
	return spreads;
}

/** *Auto*: whether two pages of this book fit side by side and can still be read. */
export function fitsTwo(pages: ReadonlyArray<ReaderPage>, stage: Size): boolean {
	const shapes = pages
		.filter((page) => !isWide(page))
		.map((page) => {
			const { width, height } = sizeOf(page);
			return width / height;
		})
		.sort((a, b) => a - b);
	const shape = shapes[Math.floor(shapes.length / 2)];
	if (shape === undefined) return false;
	const one = Math.min(stage.height, stage.width / shape);
	const two = Math.min(stage.height, (stage.width - SPREAD_GAP) / 2 / shape);
	return two >= one * KEEPS && two * shape >= LEAST_WIDTH;
}

/** How large the pages of one spread are drawn. They are equally high. */
export function drawnSizes(spread: ReadonlyArray<number>, pages: ReadonlyArray<ReaderPage>, fit: ReaderPrefs["fit"], stage: Size, zoom: number): Array<Size> {
	const sizes = spread.map((index) => sizeOf(pages[index]));
	const shapes = sizes.map(({ width, height }) => width / height);
	const room = stage.width - SPREAD_GAP * (sizes.length - 1);
	const byWidth = room / shapes.reduce((sum, shape) => sum + shape, 0);
	const whole = Math.min(stage.height, byWidth);
	const wide = sizes.length === 1 && (shapes[0] ?? 0) > 1;
	const heights: Record<ReaderPrefs["fit"], number> = {
		page: whole,
		width: byWidth,
		// One point of the picture is one of the screen.
		original: Math.max(...sizes.map(({ height }) => height)) / window.devicePixelRatio,
		smart: wide ? byWidth : whole,
	};
	const height = Math.max(1, Math.floor(heights[fit] * zoom));
	return shapes.map((shape) => ({ width: Math.max(1, Math.floor(height * shape)), height }));
}

function pixels(pages: ReadonlyArray<ReaderPage>, which: ReadonlyArray<number>): number {
	return which.reduce((sum, index) => {
		const { width, height } = sizeOf(pages[index]);
		return sum + width * height;
	}, 0);
}

/** Which spreads are ready: the one that is read, those after it, and the one before. Fewer when the pictures are very large. */
export function readyAround(spreads: ReadonlyArray<ReadonlyArray<number>>, at: number, pages: ReadonlyArray<ReaderPage>): Array<number> {
	const ready = [at];
	let used = pixels(pages, spreads[at] ?? []);
	for (const step of [1, -1] as const) {
		let left = step === 1 ? AHEAD : BEHIND;
		for (let index = at + step; left > 0; index += step) {
			const spread = spreads[index];
			if (!spread) break;
			used += pixels(pages, spread);
			if (used > MOST_PIXELS) break;
			ready.push(index);
			left -= spread.length;
		}
	}
	return ready.sort((a, b) => a - b);
}

export type Strip = {
	width: number;
	tops: ReadonlyArray<number>;
	heights: ReadonlyArray<number>;
	/** Where the last page ends. */
	bottom: number;
};

/** Where every page of a webtoon is, before any of them is drawn. */
export function stripOf(pages: ReadonlyArray<ReaderPage>, width: number, gap: number, top: number): Strip {
	const heights = pages.map((page) => {
		const size = sizeOf(page);
		return Math.max(1, Math.round((width * size.height) / size.width));
	});
	const tops: Array<number> = [];
	let at = top;
	for (const height of heights) {
		tops.push(at);
		at += height + gap;
	}
	return { width, tops, heights, bottom: at - (heights.length > 0 ? gap : 0) };
}

/** The page at this height. Between two of them it is the one above. */
export function pageAt({ tops }: Strip, height: number): number {
	let low = 0;
	let high = tops.length - 1;
	while (low < high) {
		const middle = Math.ceil((low + high) / 2);
		if ((tops[middle] ?? 0) <= height) low = middle;
		else high = middle - 1;
	}
	return low;
}

/** The pages of a strip that are drawn: what is in the window, and two windows on each side as long as the pictures are not too large. */
export function drawnAround(strip: Strip, pages: ReadonlyArray<ReaderPage>, from: number, height: number): { first: number; last: number } {
	let first = pageAt(strip, from);
	let last = pageAt(strip, from + height);
	const [least, most] = [pageAt(strip, from - 2 * height), pageAt(strip, from + 3 * height)];
	let used = 0;
	for (let index = first; index <= last; index += 1) used += pixels(pages, [index]);
	while (first > least || last < most) {
		// First what comes next.
		const next = last < most ? last + 1 : first - 1;
		used += pixels(pages, [next]);
		if (used > MOST_PIXELS) break;
		if (next > last) last = next;
		else first = next;
	}
	return { first, last };
}
