import type { LibraryCard, LibraryLayout, LibraryShow, LibrarySize, LibrarySort } from "@/stores/settingsStore.ts";
import type { Mode } from "@/types/common.ts";

/** What the page and Settings offer, in the order they show it. Apart from the components, so Settings does not load the page. */
export const LIBRARY_LAYOUTS = ["grid", "list", "compact"] as const satisfies ReadonlyArray<LibraryLayout>;
export const LIBRARY_CARDS = ["poster", "book", "spine", "banner", "info", "minimal"] as const satisfies ReadonlyArray<LibraryCard>;
export const LIBRARY_SIZES = ["small", "medium", "large"] as const satisfies ReadonlyArray<LibrarySize>;
export const LIBRARY_SHOWS = ["next", "progress", "count", "facts", "genres", "score", "native"] as const satisfies ReadonlyArray<LibraryShow>;
export const LIBRARY_SORTS = ["recent", "added", "aired", "title", "score", "size"] as const satisfies ReadonlyArray<LibrarySort>;

/** How the cards of a mode start, as in `settings.rs`. */
export function firstCards(mode: Mode): { card: LibraryCard; size: LibrarySize; show: ReadonlyArray<LibraryShow> } {
	return { card: mode === "anime" ? "poster" : "spine", size: "medium", show: ["next", "progress"] };
}

const SMALL: ReadonlyArray<LibraryShow> = ["next", "progress", "count"];
const ROOM: Record<LibraryCard, { grid: ReadonlyArray<LibraryShow>; compact: ReadonlyArray<LibraryShow> }> = {
	poster: { grid: LIBRARY_SHOWS, compact: ["progress"] },
	book: { grid: LIBRARY_SHOWS.filter((show) => show !== "native"), compact: ["progress"] },
	spine: { grid: ["progress", "count"], compact: ["progress"] },
	banner: { grid: LIBRARY_SHOWS, compact: SMALL },
	info: { grid: LIBRARY_SHOWS, compact: [...SMALL, "facts"] },
	minimal: { grid: LIBRARY_SHOWS, compact: SMALL },
};

/** What a card style can show in a layout. A line of the list has room for all of it. */
export function roomFor(card: LibraryCard, layout: LibraryLayout): ReadonlyArray<LibraryShow> {
	return layout === "list" ? LIBRARY_SHOWS : ROOM[card][layout];
}

/** A spine and a book are written in Japanese, whatever is picked. */
export function writesNative(card: LibraryCard, layout: LibraryLayout): boolean {
	return layout !== "list" && (card === "spine" || card === "book");
}
