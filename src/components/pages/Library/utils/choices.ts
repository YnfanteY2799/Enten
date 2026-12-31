import type { LibraryCard, LibraryGroup, LibraryLayout, LibraryShow, LibrarySize, LibrarySort } from "@/stores/settingsStore.ts";
import type { Mode } from "@/types/common.ts";

/** What the page and Settings offer, in the order they show it. Apart from the components, so Settings does not load the page. */
export const LIBRARY_LAYOUTS = ["grid", "list", "compact"] as const satisfies ReadonlyArray<LibraryLayout>;
export const STILL_CARDS = ["poster", "obi", "spine", "ticket", "catalogue", "upright"] as const satisfies ReadonlyArray<LibraryCard>;
export const MOVING_CARDS = ["enso", "print", "depth", "foil", "waterline", "tide", "book"] as const satisfies ReadonlyArray<LibraryCard>;
export const LIBRARY_CARDS: ReadonlyArray<LibraryCard> = [...STILL_CARDS, ...MOVING_CARDS];
export const LIBRARY_SIZES = ["small", "medium", "large"] as const satisfies ReadonlyArray<LibrarySize>;
export const LIBRARY_SHOWS = ["next", "progress", "count", "facts", "genres", "score", "native", "marks"] as const satisfies ReadonlyArray<LibraryShow>;
export const LIBRARY_SORTS = [
	"recent",
	"added",
	"aired",
	"title",
	"nearest",
	"short",
	"year",
	"score",
	"anilist",
	"size",
] as const satisfies ReadonlyArray<LibrarySort>;
export const LIBRARY_GROUPS = ["none", "genre", "decade", "maker", "stage"] as const satisfies ReadonlyArray<LibraryGroup>;
/** As in `settings.rs`. */
export const MOST_SHELVES = 12;
export const SHELF_NAME_MAX = 40;

/** How the cards of a mode start, as in `settings.rs`. */
export function firstCards(mode: Mode): { card: LibraryCard; size: LibrarySize; show: ReadonlyArray<LibraryShow> } {
	return { card: mode === "anime" ? "poster" : "spine", size: "medium", show: mode === "anime" ? ["next", "progress", "marks"] : ["next", "progress"] };
}

/** A cover with its lines under it has room for all of them, and alone in *Compact*. */
const UNDER_COVER = { grid: LIBRARY_SHOWS, compact: ["progress"] } as const;
const UNDER_NATIVE = { grid: LIBRARY_SHOWS.filter((show) => show !== "native"), compact: ["progress"] } as const;
const ROOM: Record<LibraryCard, { grid: ReadonlyArray<LibraryShow>; compact: ReadonlyArray<LibraryShow> }> = {
	poster: UNDER_COVER,
	print: UNDER_COVER,
	depth: UNDER_COVER,
	foil: UNDER_COVER,
	waterline: UNDER_COVER,
	tide: UNDER_COVER,
	upright: UNDER_NATIVE,
	book: UNDER_NATIVE,
	obi: { grid: ["next", "progress", "count", "native"], compact: ["progress", "native"] },
	spine: { grid: ["progress", "count"], compact: ["progress"] },
	ticket: { grid: LIBRARY_SHOWS, compact: ["next", "progress"] },
	enso: { grid: ["next", "progress", "count", "score"], compact: ["progress", "count"] },
	catalogue: { grid: LIBRARY_SHOWS, compact: ["next", "progress", "count", "facts"] },
};

/** What a card style can show in a layout. A line of the list has room for all of it. */
export function roomFor(card: LibraryCard, layout: LibraryLayout): ReadonlyArray<LibraryShow> {
	return layout === "list" ? LIBRARY_SHOWS : ROOM[card][layout];
}

/** These are written in Japanese, whatever is picked. */
export function writesNative(card: LibraryCard, layout: LibraryLayout): boolean {
	return layout !== "list" && (card === "spine" || card === "book" || card === "upright");
}
