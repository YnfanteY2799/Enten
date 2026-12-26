import type { LibraryCard, LibraryDesign, LibraryLayout, LibrarySort } from "@/stores/settingsStore.ts";

/** What the page and Settings offer, in the order they show it. Apart from the components, so Settings does not load the page. */
export const LIBRARY_DESIGNS = ["original", "rc18", "flow"] as const satisfies ReadonlyArray<LibraryDesign>;
export const LIBRARY_LAYOUTS = ["grid", "list", "compact"] as const satisfies ReadonlyArray<LibraryLayout>;
export const LIBRARY_CARDS = ["poster", "spine", "banner", "info", "minimal"] as const satisfies ReadonlyArray<LibraryCard>;
export const LIBRARY_SORTS = ["recent", "aired", "title", "score"] as const satisfies ReadonlyArray<LibrarySort>;
