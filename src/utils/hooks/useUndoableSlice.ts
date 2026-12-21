import { saveSlice, useSettingsSlice, type SliceKey, type SliceMap } from "@/stores/settingsStore.ts";
import { offerUndo } from "@/stores/undoStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

/** What the toast says: "Download limit: 5 MB/s". */
export type ShownChange = { name: string; value: string };

type UndoableSlice<K extends SliceKey> = {
	value: SliceMap[K];
	ready: boolean;
	/** Saves `next`. With `shown`, and while `undoable` is on, a toast offers to put back what was there before (F82, F170). */
	patch: (next: Partial<SliceMap[K]>, shown?: ShownChange) => void;
};

/**
 * {@link useSettingsSlice} with an undo toast for each change: one toast per setting, and its Undo goes back to the value
 * before the first change, however many came after it.
 *
 * @example
 * ```ts
 * const { value, patch } = useUndoableSlice("downloads", true);
 * patch({ limitDownKbps: 5120 }, { name: "Download limit", value: "5 MB/s" });
 * ```
 */
export default function useUndoableSlice<K extends SliceKey>(path: K, undoable: boolean): UndoableSlice<K> {
	// Hooks
	const t = useT();
	const slice = useSettingsSlice(path);

	// Functions
	function patch(next: Partial<SliceMap[K]>, shown?: ShownChange): void {
		const fields = Object.keys(next) as Array<keyof SliceMap[K]>;
		const previous: Partial<SliceMap[K]> = {};
		for (const field of fields) previous[field] = slice.value[field];
		if (fields.every((field) => Object.is(previous[field], next[field]))) return;
		slice.patch(next);
		if (undoable && shown) offerUndo(`${path}.${fields.join(",")}`, t("undo.setting", shown), () => saveSlice(path, previous));
	}

	return { value: slice.value, ready: slice.ready, patch };
}
