import type { Person, PersonKind } from "@/api/People/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

type Translate = IntlState["t"];

/** The tabs of the index, in their order. */
export const KINDS: Record<Mode, ReadonlyArray<PersonKind>> = {
	anime: ["studio", "staff", "character", "va"],
	manga: ["author", "artist", "character"],
};

/** Most works list one or two parts; a show's founder can have nine. */
const ROLES_SHOWN = 2;

export function personPath(id: number): string {
	return `/People/${String(id)}`;
}

/** "Director, Script" in the app's language. A role AniList has and Enten has no word for stays as it is. */
export function roleText(role: string, t: Translate): string {
	return role
		.split(", ")
		.slice(0, ROLES_SHOWN)
		.map((one) =>
			t("people.role", {
				raw: one,
				role: one
					.toLowerCase()
					.replace(/[^a-z]+/g, "_")
					.replace(/^_|_$/g, ""),
			}),
		)
		.join(", ");
}

/** What someone is, in one or two words: "Director", "Voice actor". */
export function personRole({ kind, role }: Person, t: Translate): string {
	return role && kind !== "studio" ? roleText(role, t) : t("people.kind", { kind });
}

/** Under a name in a list: "Director · 2 works in your anime". A character says where they are from. */
export function personLine(person: Person, t: Translate): string {
	const { kind, seriesTitle, inLibrary, mode } = person;
	const first = kind === "character" ? (seriesTitle ?? personRole(person, t)) : personRole(person, t);
	// One series is already named.
	if (inLibrary === 0 || (kind === "character" && seriesTitle && inLibrary === 1)) return first;
	return `${first} · ${t("people.works", { mode, count: inLibrary })}`;
}

/** "Winter 2027", "2027", or that nobody knows yet. */
export function dueText({ season, year }: SeriesCard, t: Translate): string {
	if (year === null) return t("people.next.undated");
	return season ? t(`home.widget.season.${season.toLowerCase()}`, { year }) : String(year);
}

/** Lower case and without accents, so that "saito" finds "Saitō". */
export function folded(text: string): string {
	return text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase();
}

export function isNamed({ name, nameNative, seriesTitle }: Person, query: string): boolean {
	return [name, nameNative, seriesTitle].some((text) => text !== null && folded(text).includes(query));
}
