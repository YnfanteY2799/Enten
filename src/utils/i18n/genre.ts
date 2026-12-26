import type { IntlState } from "./types.ts";

/** AniList's genres. They come in English, and each has a name in both catalogs (`search.genre.<name>`). */
const GENRES: ReadonlySet<string> = new Set([
	"Action",
	"Adventure",
	"Comedy",
	"Drama",
	"Ecchi",
	"Fantasy",
	"Hentai",
	"Horror",
	"Mahou Shoujo",
	"Mecha",
	"Music",
	"Mystery",
	"Psychological",
	"Romance",
	"Sci-Fi",
	"Slice of Life",
	"Sports",
	"Supernatural",
	"Thriller",
]);

/**
 * A genre in the user's language. What is not one of AniList's, such as a tag of the user's own, stays as it was written.
 *
 * Trap: only for showing. Filters and saved sections keep AniList's own word.
 *
 * @example
 * ```ts
 * genreName("Slice of Life", t); // "Recuentos de la vida"
 * ```
 */
export function genreName(genre: string, t: IntlState["t"]): string {
	return GENRES.has(genre) ? t(`search.genre.${genre}`) : genre;
}
