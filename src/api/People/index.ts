import { queryOptions } from "@tanstack/react-query";
import { LIBRARY_KEY } from "@/api/Library/index.ts";
import { invoke } from "@tauri-apps/api/core";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

export type PersonKind = "studio" | "staff" | "author" | "artist" | "character" | "va";

/** The lists of favorite people. A voice actor is in `staff`, an artist in `author`. */
export type FavoriteKind = "character" | "studio" | "staff" | "author";

/** Anime and manga never mix: someone who writes a manga and directs an anime is two people here. */
export type Person = {
	id: number;
	mode: Mode;
	kind: PersonKind;
	name: string;
	nameNative: string | null;
	/** What they are credited with most, in AniList's words. `null` for characters and voice actors. */
	role: string | null;
	/** How many series of the library they are in. */
	inLibrary: number;
	/** A character's series in the library. */
	seriesTitle: string | null;
	/** The user has a heart for them (F157). */
	favorite: boolean;
};

/** `role`: "Director", or `MAIN` / `SUPPORTING` for a character and their voice. */
export type SeriesCredit = { person: Person; role: string; character: Person | null };

/** `role`: more than one is written "Director, Script". `character`: who they gave their voice to. */
export type PersonWork = { role: string; character: string | null; series: SeriesCard };

export type PersonDetail = {
	person: Person;
	bio: string | null;
	/** `failed`: AniList did not answer, so this is what was kept and what the library knows. */
	anilist: "fresh" | "failed";
	/** Newest first. Not all of them are in the library. */
	works: Array<PersonWork>;
	/** Soonest first. */
	upcoming: Array<SeriesCard>;
	/** For a character, their voices. For a voice actor, their characters come first. */
	workedWith: Array<Person>;
};

// All of them are under the library's key: `enten:library-changed` also says that more people are known.

/** Everyone credited in the library. Asking also makes Enten look up the series nobody opened yet. */
export function peopleListOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "people"] as const,
		queryFn: () => invoke<Array<Person>>("people_list", { mode }),
	});
}

/** Everyone the user has a heart for, each list in their order. Also who is in none of the library's series any more. */
export function peopleFavoritesOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "loved"] as const,
		queryFn: () => invoke<ReadonlyArray<Person>>("people_favorites", { mode }),
		retry: false,
	});
}

/** Errors: `not_found` (of the other mode, or not in this list). */
export function peopleFavoriteSet(mode: Mode, kind: FavoriteKind, id: number, on: boolean): Promise<null> {
	return invoke<null>("favorite_set", { mode, kind, ref: id, on });
}

export function peopleFavoritesReorder(mode: Mode, kind: FavoriteKind, ids: ReadonlyArray<number>): Promise<null> {
	return invoke<null>("favorites_reorder", { mode, kind, refs: ids });
}

export function personOptions(mode: Mode, id: number) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "person", id] as const,
		queryFn: () => invoke<PersonDetail>("people_get", { id }),
		retry: false,
	});
}

/** Who made a series and who is in it: studios, staff, then the main characters with their voices, then the others. */
export function seriesCreditsOptions(mode: Mode, seriesId: number) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "credits", seriesId] as const,
		queryFn: () => invoke<Array<SeriesCredit>>("series_credits", { seriesId }),
		retry: false,
	});
}
