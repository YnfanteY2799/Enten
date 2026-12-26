import { isWidget, sectionKind } from "./catalog.ts";

import type { HomeBlock, HomeBlockType, HomeWidth } from "@/api/Home/index.ts";

/** Widest first, as the builder offers them. */
export const WIDTHS: ReadonlyArray<HomeWidth> = ["full", "two_thirds", "half", "third"];

/** A row has six columns: enough for halves and thirds. */
const ROW = 6;
export const SPAN: Record<HomeWidth, number> = { full: ROW, two_thirds: 4, half: 3, third: 2 };

/**
 * Where the sections lie: rows of six columns, one section under the other where there is no room for two. The rows are the browser's own:
 * a section that does not fit beside the last one starts the next row. The design of the page sets the gaps (`BOARDS`).
 */
export const BOARD = "grid grid-cols-1 @3xl:grid-cols-6";

export const COLUMNS: Record<HomeWidth, string> = {
	full: "min-w-0 @3xl:col-span-6",
	two_thirds: "min-w-0 @3xl:col-span-4",
	half: "min-w-0 @3xl:col-span-3",
	third: "min-w-0 @3xl:col-span-2",
};

/** From here up `BOARD` has its columns: Tailwind's `@3xl`, in pixels. */
export const DIVIDES_FROM = 768;

/** Spotlight is a wide picture with words on it: under two thirds of the page it has room for neither. */
export function widthsFor(type: HomeBlockType): ReadonlyArray<HomeWidth> {
	return type === "hero" ? ["full", "two_thirds"] : WIDTHS;
}

export function widthOf({ type, config }: Pick<HomeBlock, "type" | "config">): HomeWidth {
	return config.width ?? sectionKind(type).width ?? (isWidget(type) ? "third" : "full");
}

/** The room left at the end of a row, after its last section, and what would fill it. */
export type Room = { after: string; before: string | null; width: HomeWidth };

/**
 * The rows with room for one more, as the browser lays them out.
 *
 * @example
 * ```ts
 * roomsOf([half, full]); // [{ after: half.id, before: full.id, width: "half" }]
 * ```
 */
export function roomsOf(blocks: ReadonlyArray<HomeBlock>): Array<Room> {
	const rooms: Array<Room> = [];
	let used = 0;
	blocks.forEach((block, index) => {
		const span = SPAN[widthOf(block)];
		used = used + span > ROW ? span : used + span;
		const next = blocks[index + 1];
		if (next && used + SPAN[widthOf(next)] <= ROW) return;
		const width = WIDTHS.find((one) => SPAN[one] <= ROW - used);
		if (width) rooms.push({ after: block.id, before: next?.id ?? null, width });
		used = 0;
	});
	return rooms;
}
