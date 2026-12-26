import { queryOptions } from "@tanstack/react-query";
import { LIBRARY_KEY } from "@/api/Library/index.ts";
import { invoke } from "@tauri-apps/api/core";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

export type PersonKind = "studio" | "staff" | "author" | "artist" | "character" | "va";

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

// All three are under the library's key: `enten:library-changed` also says that more people are known.

/** Everyone credited in the library. Asking also makes Enten look up the series nobody opened yet. */
export function peopleListOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "people"] as const,
		queryFn: () => invoke<Array<Person>>("people_list", { mode }),
	});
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
