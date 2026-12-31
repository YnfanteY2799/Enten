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

/** A number for a card that is drawn like one of the library and may have no row there. It opens nothing. */
export function standInId({ seriesRef, seriesId }: Named): number {
	return seriesRef ? Number(seriesRef.id) : (seriesId ?? 0);
}

const SITES: Readonly<Record<SeriesRef["provider"], string>> = {
	anilist: "https://anilist.co",
	mal: "https://myanimelist.net",
	kitsu: "https://kitsu.app",
};

/** The page of a series at a tracker. */
export function trackerPage({ provider, id }: SeriesRef, mode: Mode): string {
	return `${SITES[provider]}/${mode}/${encodeURIComponent(id)}`;
}
