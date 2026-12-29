import { LIBRARY_KEY, categoriesOptions, categoriesReorder, categoryRemove, categorySave, type Category } from "@/api/Library/index.ts";
import { showToast, useHiddenKeys } from "@/stores/undoStore.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { removeLater } from "@/utils/functions/removeLater.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { nameProblem } from "./categories.ts";
import { useMemo } from "react";

import type { Mode } from "@/types/common.ts";

type UseCategories = {
	/** In the order of the tabs, without one that is being removed. */
	categories: ReadonlyArray<Category>;
	/** The new one, or why there is none. */
	create: (name: string) => Promise<Category | string>;
	/** `null`, or why it kept its name. */
	rename: (category: Category, name: string) => Promise<string | null>;
	change: (category: Category, next: Partial<Pick<Category, "sort" | "takesNew" | "hidden">>) => Promise<void>;
	/** One place to the left (-1) or to the right (1). */
	move: (category: Category, step: 1 | -1) => void;
	/** Off the bar now, and removed once the undo toast ends. Its series stay. */
	remove: (category: Category) => void;
};

/**
 * The categories of a mode (D-88): shelves the user fills by hand. Which series are in one is on the series, and changes through `LibraryEdits`.
 *
 * `open`: `false` asks for nothing, for a place that only needs them when it opens.
 *
 * @example
 * ```ts
 * const { categories, create } = useCategories(mode);
 * const made = await create("Comfort rewatch");
 * ```
 */
export default function useCategories(mode: Mode, open = true): UseCategories {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const hidden = useHiddenKeys();
	const { data } = useQuery({ ...categoriesOptions(mode), enabled: open && isTauriRuntime() });

	// Memoized Constants
	const categories = useMemo(() => (data ?? []).filter(({ id }) => !hidden.has(`category-${String(id)}`)), [data, hidden]);

	// Constants
	const { queryKey } = categoriesOptions(mode);

	// Functions
	function show(next: (all: Array<Category>) => Array<Category>): void {
		client.setQueryData(queryKey, (prev) => prev && next(prev));
	}

	function again(): Promise<void> {
		return client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
	}

	function failed(cause: unknown): void {
		void again();
		showToast({ key: "category-failed", tone: "error", text: nameProblem(cause, t) });
	}

	async function create(name: string): Promise<Category | string> {
		try {
			const made = await categorySave({ mode, name });
			show((all) => [...all.filter(({ id }) => id !== made.id), made]);
			return made;
		} catch (cause) {
			return nameProblem(cause, t);
		}
	}

	async function rename({ id }: Category, name: string): Promise<string | null> {
		try {
			const saved = await categorySave({ id, mode, name });
			show((all) => all.map((one) => (one.id === id ? saved : one)));
			return null;
		} catch (cause) {
			return nameProblem(cause, t);
		}
	}

	async function change({ id, name }: Category, next: Partial<Pick<Category, "sort" | "takesNew" | "hidden">>): Promise<void> {
		// Only one of them takes the new ones.
		show((all) => all.map((one) => (one.id === id ? { ...one, ...next } : next.takesNew ? { ...one, takesNew: false } : one)));
		await categorySave({ id, mode, name, ...next }).catch(failed);
	}

	function move({ id }: Category, step: 1 | -1): void {
		// Past the one beside it on the bar: one that waits for its undo toast is still in the list.
		const beside = categories[categories.findIndex((one) => one.id === id) + step];
		if (!data || !beside) return;
		const swapped = data.map((one) => (one.id === id ? beside : one.id === beside.id ? (data.find((mine) => mine.id === id) ?? one) : one));
		show(() => swapped);
		categoriesReorder(
			mode,
			swapped.map((one) => one.id),
		).catch(failed);
	}

	function remove({ id, name }: Category): void {
		removeLater({
			key: `category-${String(id)}`,
			text: t("library.cat.removed", { name }),
			remove: () => categoryRemove(id),
			forget: () => show((all) => all.filter((one) => one.id !== id)),
			failed: (cause) => t("undo.removeFailed", { name, error: ipcMessage(cause, t("undo.failed")) }),
		});
	}

	return { categories, create, rename, change, move, remove };
}
