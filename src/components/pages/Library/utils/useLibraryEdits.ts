import {
	LIBRARY_KEY,
	favoriteSet,
	favoritesReorder,
	libraryRemove,
	librarySet,
	libraryListOptions,
	seriesDetailOptions,
	type LibraryChange,
	type LibraryItem,
	type ListStatus,
} from "@/api/Library/index.ts";
import { dismissToast, showToast, undoToast } from "@/stores/undoStore.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { removeLater } from "@/utils/functions/removeLater.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import type { Mode } from "@/types/common.ts";

export type LibraryEdits = {
	/** Moves it now, with an Undo: the card may leave the tab it is on. */
	setStatus: (item: LibraryItem, status: ListStatus) => void;
	/** 0–10, or `null` for no score. */
	setScore: (item: LibraryItem, score: number | null) => void;
	/** Also for a series that is not in the library. */
	setFavorite: (item: Pick<LibraryItem, "seriesId" | "title">, on: boolean) => void;
	/** Every favorite, in the new order. */
	orderFavorites: (seriesIds: ReadonlyArray<number>) => void;
	/** Out of the library once the undo toast ends. Its files stay, unless the toast's *Delete files too* is used. */
	remove: (item: LibraryItem) => void;
};

type UseLibraryEdits = {
	/** The same object as long as the mode and the language are, so a card that did not change is not drawn again. */
	edits: LibraryEdits;
	/** The series whose files are about to go to the recycle bin: the dialog asks first. */
	binning: LibraryItem | null;
	closeBin: () => void;
	bin: (item: LibraryItem) => Promise<void>;
};

/** What `library_remove` can say no with, and has words for. */
const REMOVE_ERRORS: ReadonlySet<string> = new Set(["trash_failed", "folder_offline"]);

/**
 * Quick edit (F167): status, score, heart and remove. Each change shows at once and is taken back when Enten could not save it.
 *
 * @example
 * ```ts
 * const { edits } = useLibraryEdits(mode);
 * edits.setStatus(item, "completed");
 * ```
 */
export default function useLibraryEdits(mode: Mode): UseLibraryEdits {
	// State
	const [binning, setBinning] = useState<LibraryItem | null>(null);

	// Hooks
	const { t } = useIntl();
	const client = useQueryClient();

	// Memoized Constants
	const { edits, forget } = useMemo(() => {
		const { queryKey } = libraryListOptions(mode);

		function show(seriesId: number, next: Partial<LibraryItem>): void {
			client.setQueryData(queryKey, (prev) => prev?.map((item) => (item.seriesId === seriesId ? { ...item, ...next } : item)));
			client.setQueryData(seriesDetailOptions(mode, seriesId).queryKey, (prev) =>
				prev?.inLibrary ? { ...prev, inLibrary: { ...prev.inLibrary, ...next } } : prev,
			);
		}

		function failed(name: string, cause: unknown): void {
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
			showToast({ key: "library-edit", tone: "error", text: t("library.edit.failed", { name, error: ipcMessage(cause, t("undo.failed")) }) });
		}

		async function change(item: LibraryItem, next: LibraryChange): Promise<void> {
			show(item.seriesId, next);
			try {
				show(item.seriesId, await librarySet(item.seriesId, next));
			} catch (cause) {
				failed(item.title, cause);
			}
		}

		function forgetSeries(seriesId: number): void {
			client.setQueryData(queryKey, (prev) => prev?.filter((item) => item.seriesId !== seriesId));
			client.setQueryData(seriesDetailOptions(mode, seriesId).queryKey, (prev) => prev && { ...prev, inLibrary: null });
		}

		const actions: LibraryEdits = {
			setStatus: (item, status) => {
				if (item.status === status) return;
				void change(item, { status });
				showToast({
					key: `status-${item.seriesId}`,
					text: t("library.edit.moved", { name: item.title, status: t(`library.status.${status}`, { mode }) }),
					undo: () => void change(item, { status: item.status }),
				});
			},
			setScore: (item, score) => void change(item, { score }),
			setFavorite: async (item, on) => {
				show(item.seriesId, { favorite: on ? Number.MAX_SAFE_INTEGER : null });
				client.setQueryData(seriesDetailOptions(mode, item.seriesId).queryKey, (prev) => prev && { ...prev, favorite: on });
				try {
					await favoriteSet(mode, item.seriesId, on);
				} catch (cause) {
					failed(item.title, cause);
				}
			},
			orderFavorites: async (seriesIds) => {
				const places = new Map(seriesIds.map((id, place) => [id, place]));
				client.setQueryData(queryKey, (prev) => prev?.map((item) => ({ ...item, favorite: places.get(item.seriesId) ?? item.favorite })));
				try {
					await favoritesReorder(mode, seriesIds);
				} catch (cause) {
					failed(t("library.tab.favorites"), cause);
				}
			},
			remove: (item) => {
				const name = item.title;
				const id = removeLater({
					key: `series-${item.seriesId}`,
					text: t(item.onDisk > 0 ? "library.remove.kept" : "undo.removed", { name }),
					remove: () => libraryRemove(item.seriesId, false),
					forget: () => forgetSeries(item.seriesId),
					failed: (cause) => t("undo.removeFailed", { name, error: ipcMessage(cause, t("undo.failed")) }),
					action:
						item.onDisk > 0
							? {
									label: t("library.remove.files"),
									// Undone first, so the toast's close after the button finds nothing to remove.
									run: (): void => {
										undoToast(id);
										setBinning(item);
									},
								}
							: undefined,
				});
			},
		};
		return { edits: actions, forget: forgetSeries };
	}, [client, mode, t]);

	// Functions
	async function bin(item: LibraryItem): Promise<void> {
		const name = item.title;
		setBinning(null);
		showToast({ key: "library-bin", tone: "busy", seconds: null, text: t("library.bin.busy", { name }) });
		try {
			await libraryRemove(item.seriesId, true);
			forget(item.seriesId);
			showToast({ key: "library-bin", tone: "done", text: t("library.bin.done", { name }) });
		} catch (cause) {
			const code = ipcCode(cause) ?? "";
			dismissToast("library-bin");
			const text = REMOVE_ERRORS.has(code) ? t(`library.bin.${code}`, { name }) : t("undo.removeFailed", { name, error: ipcMessage(cause, t("undo.failed")) });
			showToast({ key: "library-bin-failed", tone: "error", text });
		}
	}

	return { edits, binning, closeBin: () => setBinning(null), bin };
}
