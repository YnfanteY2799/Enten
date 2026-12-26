import type { LibraryPrefs } from "@/stores/settingsStore.ts";
import type { LibraryEdits } from "../utils/useLibraryEdits.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ShelfTab } from "../utils/shelf.ts";
import type { Mode } from "@/types/common.ts";

/** What every design of the Library gets. The page keeps the data, the address and the settings; a design only lays them out. */
export type ShelfDesignProps = {
	mode: Mode;
	/** The whole library of the mode, in no order. Never empty. */
	items: ReadonlyArray<LibraryItem>;
	tab: ShelfTab;
	tag: string | null;
	prefs: LibraryPrefs;
	edits: LibraryEdits;
	onTab: (tab: ShelfTab) => void;
	onTag: (tag: string | null) => void;
	onPrefs: (next: Partial<LibraryPrefs>) => void;
};
