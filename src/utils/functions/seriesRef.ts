import type { SeriesCard, SeriesRef } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type Named = Pick<SeriesCard, "seriesRef" | "seriesId">;

/**
 * One word for a series, whoever told of it: the same for a card of a tracker and for the series of the library that it is.
 *
 * @example
 * ```ts
 * const owned = new Set(library.map(seriesKey));
 * owned.has(seriesKey(card));
 * ```
 */
export function seriesKey({ seriesRef, seriesId }: Named): string {
	return seriesRef ? `${seriesRef.provider}:${seriesRef.id}` : `local:${String(seriesId)}`;
}

/** What a tracker calls it. A series that nobody was asked about has nothing to send, and says so. */
export function refOf({ seriesRef }: Pick<SeriesCard, "seriesRef">): SeriesRef {
	if (!seriesRef) throw new Error("no tracker knows that series");
	return seriesRef;
}

/** AniList's number, by which the order of a story is kept. 0 when AniList does not have it. */
export function anilistIdOf({ seriesRef }: Pick<SeriesCard, "seriesRef">): number {
	return seriesRef?.provider === "anilist" ? Number(seriesRef.id) : 0;
}

/** A number for a card that is drawn like one of the library and may have no row there. It opens nothing. */
export function standInId({ seriesRef, seriesId }: Named): number {
	return seriesRef ? Number(seriesRef.id) : (seriesId ?? 0);
}

/** The page of a series at AniList, or `null`. */
export function anilistPage(series: Pick<SeriesCard, "seriesRef">, mode: Mode): string | null {
	const id = anilistIdOf(series);
	return id > 0 ? `https://anilist.co/${mode}/${String(id)}` : null;
}
