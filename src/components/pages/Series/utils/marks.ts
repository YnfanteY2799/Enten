import { CheckIcon, ClockIcon, HardDriveIcon, type Icon } from "@phosphor-icons/react";

import type { Unit, UnitMarker, UnitState } from "@/api/Library/index.ts";

/** In the order of the legend. */
export const MARKERS: ReadonlyArray<UnitMarker> = ["canon", "mixed", "filler", "recap"];

/** Episodes in a row that are the same thing. `null`: nobody said what they are. */
export type MarkRun = { marker: UnitMarker | null; units: ReadonlyArray<Unit> };

/** The word of a kind, and its colour on a tag and on the strip. */
export const MARK_TONE: Record<UnitMarker, { tag: string; bar: string }> = {
	canon: { tag: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300", bar: "bg-emerald-500/50" },
	mixed: { tag: "bg-amber-500/16 text-amber-800 dark:text-amber-200", bar: "bg-amber-500" },
	filler: { tag: "bg-rose-500/12 text-rose-700 dark:text-rose-300", bar: "bg-rose-500" },
	recap: { tag: "bg-sky-500/12 text-sky-800 dark:text-sky-300", bar: "bg-sky-500" },
};

/** Each state looks different without its colour too. */
export const TILE_TONE: Record<UnitState, string> = {
	watched: "bg-primary/18 text-foreground/75 hover:bg-primary/30",
	in_progress: "bg-foreground/12 hover:bg-foreground/20",
	on_disk: "bg-foreground/12 hover:bg-foreground/20",
	downloading: "bg-foreground/6 hover:bg-foreground/14",
	missing: "border border-dashed border-foreground/30 text-muted-foreground hover:border-foreground/60 hover:text-foreground",
	upcoming: "text-muted-foreground hover:bg-foreground/6",
};

export const TILE_GLYPH: Partial<Record<UnitState, Icon>> = { watched: CheckIcon, on_disk: HardDriveIcon, upcoming: ClockIcon };

/** Filler and recaps: what can be passed over. */
export const isAside = ({ marker }: Unit): boolean => marker === "filler" || marker === "recap";

/**
 * The episodes as runs of one kind. A number that is not known ends a run.
 *
 * @example
 * ```ts
 * runsOf(units); // [{ marker: "canon", units: [...] }, { marker: "filler", units: [...] }]
 * ```
 */
export function runsOf(units: ReadonlyArray<Unit>): Array<MarkRun> {
	const runs: Array<{ marker: UnitMarker | null; units: Array<Unit> }> = [];
	for (const unit of units) {
		const run = runs[runs.length - 1];
		const last = run?.units[run.units.length - 1];
		if (run && last && run.marker === unit.marker && unit.number - last.number <= 1) run.units.push(unit);
		else runs.push({ marker: unit.marker, units: [unit] });
	}
	return runs;
}

/** "26–38", or "44". */
export function spanText({ units }: MarkRun): string {
	const [first, last] = [units[0]?.number ?? 0, units[units.length - 1]?.number ?? 0];
	return first === last ? String(first) : `${String(first)}–${String(last)}`;
}

const ONE = /^(?:e|ep|episodes?|episodios?)?\.?\s*(\d+(?:\.\d+)?)(?:\s*(?:-|–|—|~|to|a)\s*(?:e|ep)?\.?\s*(\d+(?:\.\d+)?))?$/i;

/**
 * Reads episodes as people write them in a guide: "26-38, 44, E50 to E52". `wrong`: the pieces that are no number of this series.
 *
 * @example
 * ```ts
 * readSpans("26-38, 44, x", units); // { units: [...], wrong: ["x"] }
 * ```
 */
export function readSpans(text: string, units: ReadonlyArray<Unit>): { units: ReadonlyArray<Unit>; wrong: ReadonlyArray<string> } {
	const pieces = text
		.split(/[,;\n]+/)
		.map((piece) => piece.trim())
		.filter(Boolean);
	const found = new Set<Unit>();
	const wrong: Array<string> = [];
	for (const piece of pieces) {
		const [, from, to] = ONE.exec(piece) ?? [];
		const [first, last] = [Number(from), Number(to ?? from)];
		const inside = from === undefined ? [] : units.filter(({ number }) => number >= Math.min(first, last) && number <= Math.max(first, last));
		if (inside.length === 0) wrong.push(piece);
		for (const unit of inside) found.add(unit);
	}
	return { units: [...found], wrong };
}
