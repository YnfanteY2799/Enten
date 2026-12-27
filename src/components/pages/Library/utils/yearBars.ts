import { ditherAt, putCell, type Rgb } from "@/components/ui/dither/dither.ts";

type YearFrame = {
	counts: ReadonlyArray<number>;
	/** The chosen places, both in. */
	from: number;
	to: number;
	over: number | null;
	ink: Rgb;
	paper: Rgb;
};

/** The least a year with a series rises, in cells: one next to forty can still be seen. */
const LEAST = 6;

/**
 * Paints a column for each year: solid at its top and thinner towards the ground, in the palette's ink when the year is chosen and in faint paper
 * when it is not. A year without a series is a dot on the ground.
 *
 * @example
 * ```ts
 * paintYears(image, { counts: [1, 0, 4], from: 1, to: 2, over: null, ink, paper });
 * ```
 */
export function paintYears(image: ImageData, { counts, from, to, over, ink, paper }: YearFrame): void {
	const { width: cols, height: rows } = image;
	const most = Math.max(1, ...counts);
	const wide = cols / counts.length;
	const gap = wide >= 10 ? 3 : wide >= 5 ? 2 : wide >= 3 ? 1 : 0;
	image.data.fill(0);
	counts.forEach((count, index) => {
		const on = index >= from && index <= to;
		const color = on || index === over ? ink : paper;
		const left = Math.round(index * wide + gap / 2);
		const right = Math.max(left + 1, Math.round((index + 1) * wide - gap / 2));
		const top = rows - (count === 0 ? 1 : Math.round(LEAST + (count / most) * (rows - LEAST)));
		for (let y = Math.max(0, top); y < rows; y++) {
			const deep = (y - top) / Math.max(1, rows - top);
			const strength = y - top < 2 || index === over ? 1 : 0.86 - 0.42 * deep;
			for (let x = left; x < right; x++) {
				// Round shoulders on the wider ones.
				if (y === top && right - left > 4 && count > 0 && (x === left || x === right - 1)) continue;
				if (strength > ditherAt(x, y)) putCell(image, x, y, color, on ? 255 : index === over ? 190 : 80);
			}
		}
	});
}
