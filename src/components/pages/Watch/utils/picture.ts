import type { Picture } from "@/api/Player/index.ts";

/** Up to twice as large. */
export const ZOOMS = { min: 100, max: 200, step: 1 } as const;

export const SHAPES: ReadonlyArray<Picture["shape"]> = ["file", "4:3", "16:9", "2.35:1"];
export const LINES: ReadonlyArray<Picture["lines"]> = ["auto", "on", "off"];

/** As usual: nothing is kept then. */
export const AS_IN_THE_FILE: Picture = { fill: false, zoom: 100, shape: "file", lines: "auto" };

export function isAsInTheFile({ fill, zoom, shape, lines }: Picture): boolean {
	return !fill && zoom === 100 && shape === "file" && lines === "auto";
}
