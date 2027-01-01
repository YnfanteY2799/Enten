import { catTab } from "./categories.ts";

import type { LibraryShelf } from "@/stores/settingsStore.ts";
import type ShelfNames from "../parts/line/ShelfNames.tsx";
import type { Category } from "@/api/Library/index.ts";
import type useOwnShelves from "./useOwnShelves.ts";
import type useCategories from "./useCategories.ts";
import type { ComponentProps } from "react";
import type useVeil from "./useVeil.ts";

type Own = NonNullable<ComponentProps<typeof ShelfNames>["own"]>;

/** What the line over the shelf can do with the user's own shelf that is open. */
export function ownShelf(
	own: LibraryShelf,
	{ shelves, move, remove, rename }: Pick<ReturnType<typeof useOwnShelves>, "shelves" | "move" | "remove" | "rename">,
): Own {
	return {
		id: own.id,
		kind: "own",
		name: own.name,
		takesNew: null,
		hidden: null,
		count: shelves.length,
		place: shelves.indexOf(own),
		onMove: (step): void => move(own, step),
		onRemove: (): void => remove(own),
		onRename: (name) => {
			rename(own, name);
			return null;
		},
	};
}

type CategoryActions = {
	cats: ReturnType<typeof useCategories>;
	/** Opens a tab. */
	open: (tab: string) => void;
	veil: ReturnType<typeof useVeil>;
};

/** The same for the category that is open. */
export function ownCategory(category: Category, { cats, open, veil }: CategoryActions): Own {
	return {
		id: catTab(category.id),
		kind: "category",
		name: category.name,
		count: cats.categories.length,
		place: cats.categories.indexOf(category),
		onMove: (step): void => cats.move(category, step),
		onRename: (name) => cats.rename(category, name),
		onRemove: (): void => {
			open("all");
			cats.remove(category);
		},
		takesNew: { on: category.takesNew, onChange: (takesNew): void => void cats.change(category, { takesNew }) },
		hidden: { on: category.hidden, onChange: (on): void => void veil(category, on) },
	};
}
