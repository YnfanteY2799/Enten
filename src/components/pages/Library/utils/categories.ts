import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";

import type { Category, LibraryItem } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { ShelfFilter } from "./filter.ts";

/** As many as `category_save` allows. */
export const MOST_CATEGORIES = 40;

/** The address of a category: `?tab=cat-3`. */
const CAT = "cat-";

export function catTab(id: number): string {
	return `${CAT}${String(id)}`;
}

export function catIdOf(raw: string | null): number | null {
	const id = raw?.startsWith(CAT) ? Number(raw.slice(CAT.length)) : Number.NaN;
	return Number.isInteger(id) ? id : null;
}

export function isIn(item: LibraryItem, id: number): boolean {
	return item.categories.some((one) => one.id === id);
}

function placeIn(item: LibraryItem, id: number): number {
	return item.categories.find((one) => one.id === id)?.position ?? 0;
}

/** What is in a category, in the order the user gave it. */
export function inCategory(items: ReadonlyArray<LibraryItem>, id: number): Array<LibraryItem> {
	return items.filter((item) => isIn(item, id)).sort((a, b) => placeIn(a, id) - placeIn(b, id));
}

/** A series put in a category at a place, or taken out with `null`. */
export function placed(item: LibraryItem, id: number, position: number | null): LibraryItem {
	const rest = item.categories.filter((one) => one.id !== id);
	return { ...item, categories: position === null ? rest : [...rest, { id, position }] };
}

/** Which of these series are in it: all, some, or none. */
export function share(items: ReadonlyArray<LibraryItem>, id: number): boolean | "some" {
	const count = items.filter((item) => isIn(item, id)).length;
	return count === 0 ? false : count === items.length || "some";
}

/** Their names by their id, as the filter keeps them, in the order of the tabs. */
export function namesOf(categories: ReadonlyArray<Category>): ReadonlyMap<string, string> {
	return new Map(categories.map(({ id, name }) => [String(id), name]));
}

/** The filter with the category that is open in it. */
export function withCat(filter: ShelfFilter, id: number | null): ShelfFilter {
	return id === null ? filter : { ...filter, cat: { ...filter.cat, [String(id)]: true } };
}

/** Why a category could not be saved, in words. */
export function nameProblem(cause: unknown, t: IntlState["t"]): string {
	return ipcCode(cause) === "name_taken" ? t("library.cat.taken") : t("library.cat.failed", { error: ipcMessage(cause, t("undo.failed")) });
}
