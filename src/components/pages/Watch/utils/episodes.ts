import type { SeriesDetail, Unit } from "@/api/Library/index.ts";

/** An episode that is on this computer. */
export type Playable = Unit & { file: NonNullable<Unit["file"]> };

/** What comes next: an episode of the series that plays, or, with `of`, one of another series or of the play queue (D-93). */
export type NextUp = Pick<Unit, "kind" | "number" | "title"> & {
	file: { id: number; path: string | null };
	of?: { seriesId: number; title: string; cover: string | null; queued?: boolean };
};

/** The episodes in order. Two of them can be in one file. */
export function playable(detail: SeriesDetail | undefined): Array<Playable> {
	return (detail?.units ?? [])
		.filter((unit): unit is Playable => unit.kind === "episode" && unit.file !== null && !unit.file.missing)
		.sort((a, b) => a.number - b.number);
}

/** The first episode that is not on this computer between the file that plays and the one after it. `all`: the ones that are passed over
 * are no gap (F27). */
export function gapBefore(units: ReadonlyArray<Playable>, fileId: number | null, next: NextUp | null, all: ReadonlyArray<Unit> = []): number | null {
	const [last] = units.filter(({ file }) => file.id === fileId).slice(-1);
	// What the user put there leaves nothing out.
	if (!last || !next || next.of || next.kind !== last.kind) return null;
	const passed = new Set(all.filter(({ kind, skipped }) => kind === last.kind && skipped).map(({ number }) => number));
	let wanted = Math.floor(last.number) + 1;
	while (passed.has(wanted)) wanted += 1;
	return next.number > wanted ? wanted : null;
}

/** The files before and after the one that plays. After it, filler and recaps that are passed over are left out (F27). */
export function around(units: ReadonlyArray<Playable>, fileId: number | null): { previous: Playable | null; next: Playable | null } {
	const first = units.findIndex(({ file }) => file.id === fileId);
	if (first < 0) return { previous: null, next: null };
	// Two episodes in one file stand together.
	const last = first + units.filter(({ file }) => file.id === fileId).length - 1;
	const before = units[first - 1];
	return {
		previous: before ? (units.find(({ file }) => file.id === before.file.id) ?? before) : null,
		next: units.slice(last + 1).find(({ skipped }) => !skipped) ?? null,
	};
}
