import type { FavoriteKind, Person, PersonKind } from "@/api/People/index.ts";
import type { Mode } from "@/types/common.ts";

/** The lists of favorites of a mode, in the order of the tabs. */
export const LISTS: Record<Mode, ReadonlyArray<FavoriteKind>> = {
	anime: ["studio", "staff", "character"],
	manga: ["author", "character"],
};

/** The list someone is in. As on AniList a voice actor is staff, and an artist is an author. */
export function listOf(kind: PersonKind): FavoriteKind {
	if (kind === "va") return "staff";
	return kind === "artist" ? "author" : kind;
}

/** The ones of one list, in the user's order. */
export function lovedIn(people: ReadonlyArray<Person>, list: FavoriteKind): Array<Person> {
	return people.filter(({ kind }) => listOf(kind) === list);
}
