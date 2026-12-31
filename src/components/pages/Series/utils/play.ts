import { unitName } from "@/components/pages/Library/utils/words.ts";

import type { LibraryFile, SeriesDetail, Unit } from "@/api/Library/index.ts";
import type { ReadTarget } from "@/stores/readerStore.ts";
import type { PlayTarget } from "@/stores/playerStore.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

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

/** What a manga program opens. */
const BOOK = /\.(cbz|zip|cbr|cb7|pdf|epub)$/i;
/** The first page of a folder of pictures. Enten reads those too, when they are a chapter: an artbook as loose pictures is none. */
const PAGE = /\.(jpe?g|png|webp|avif|gif)$/i;

/** What *Read* opens, for a chapter, a volume or a file that is none. `null`: there is nothing here to read. */
export function bookOf({ mode, series }: SeriesDetail, file: LibraryFile | null, unit: Unit | null, t: IntlState["t"]): ReadTarget | null {
	if (mode !== "manga" || !file || file.missing || !(BOOK.test(file.path) || (unit && PAGE.test(file.path)))) return null;
	return { fileId: file.id, name: unit ? `${series.title} ${unitName(unit, t)}` : file.name };
}

/** Where it goes on, when that is not the beginning. */
export function leftAt({ progress }: Unit): number | null {
	return progress && (progress.positionS ?? 0) >= 5 ? progress.positionS : null;
}
