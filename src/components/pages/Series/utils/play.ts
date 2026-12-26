import type { LibraryFile, SeriesDetail, Unit } from "@/api/Library/index.ts";
import type { PlayTarget } from "@/stores/playerStore.ts";

/**
 * What *Watch* opens, for an episode or for a file that is none. `null`: there is nothing here to watch.
 *
 * @example
 * ```ts
 * const target = targetOf(detail, unit.file, unit);
 * ```
 */
export function targetOf({ mode, series }: SeriesDetail, file: LibraryFile | null, unit: Unit | null): PlayTarget | null {
	if (mode !== "anime" || !file || file.missing) return null;
	return {
		fileId: file.id,
		seriesId: series.seriesId ?? null,
		series: series.title,
		cover: series.cover,
		unit: unit && { kind: unit.kind, number: unit.number },
		name: unit ? unit.title : file.name,
		path: file.path,
	};
}

/** Where it goes on, when that is not the beginning. */
export function leftAt({ progress }: Unit): number | null {
	return progress && (progress.positionS ?? 0) >= 5 ? progress.positionS : null;
}
