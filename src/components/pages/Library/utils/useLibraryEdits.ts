import {
	LIBRARY_KEY,
	favoriteSet,
	favoritesReorder,
	libraryRemove,
	librarySet,
	librarySetMany,
	seriesCoverSet,
	libraryListOptions,
	seriesDetailOptions,
	unitsSetDone,
	categoryArrange,
	categoryPut,
	franchiseSet,
	type Category,
	type LibraryChange,
	type LibraryItem,
	type ListStatus,
	type ManyChange,
} from "@/api/Library/index.ts";
import { dismissToast, showToast, undoToast, type ToastInput } from "@/stores/undoStore.ts";
import { ipcCode, ipcMessage } from "@/utils/functions/helpers.ts";
import { removeLater } from "@/utils/functions/removeLater.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { anilistTitle, doneKey } from "./shelf.ts";
import { inCategory, isIn, placed } from "./categories.ts";
import { addWaiting, dropWaiting, settle, type ProgressChange, type Waiting } from "./several.ts";

import type { OwnCover } from "./picture.ts";
import type { Mode } from "@/types/common.ts";

export type LibraryEdits = {
	/** Moves it now, with an Undo: the card may leave the tab it is on. */
	setStatus: (item: LibraryItem, status: ListStatus) => void;
	/** Any of its details, at once. */
	change: (item: LibraryItem, next: LibraryChange) => void;
	/** How far along it is, up or down. Shows now, and is saved once the undo toast ends, because it changes many at once. */
	setDone: (item: Pick<LibraryItem, "seriesId" | "title">, done: number) => void;
	/** *Edit progress*: the count with the shelf, the score and the dates. Shows now, and is saved once the undo toast ends. */
	setProgress: (item: LibraryItem, next: ProgressChange) => void;
	/** The user's own cover, or `null` for AniList's (F128). Shows now, and is saved once the undo toast ends. */
	setCover: (item: LibraryItem, cover: OwnCover | null) => void;
	/** Opens *Edit* for this series (`?edit=`). */
	open: (seriesId: number) => void;
	/** Opens *Share* for one of its files (`?share=`). */
	share: (seriesId: number) => void;
	/** Opens *A look inside* (`?look=`). */
	look: (seriesId: number) => void;
	/** 0–10, or `null` for no score. */
	setScore: (item: LibraryItem, score: number | null) => void;
	/** Also for a series that is not in the library. */
	setFavorite: (item: Pick<LibraryItem, "seriesId" | "title">, on: boolean) => void;
	/** Every favorite, in the new order. */
	orderFavorites: (seriesIds: ReadonlyArray<number>) => void;
	/** In a category or out of it, now. Taking out has an Undo that puts them back in their places; so does putting in several. */
	putIn: (items: ReadonlyArray<LibraryItem>, category: Pick<Category, "id" | "name">, on: boolean) => void;
	/** A category in its new order. */
	arrange: (category: Pick<Category, "id" | "name">, seriesIds: ReadonlyArray<number>) => void;
	/** Its own card, or back on the one of its story (D-88). Now, with an Undo. */
	setApart: (item: Pick<LibraryItem, "seriesId" | "title">, apart: boolean) => void;
	/** Out of the library once the undo toast ends. Its files stay, unless the toast's *Delete files too* is used. */
	remove: (item: LibraryItem) => void;
	/** The same change for several (F71): shows now, one Undo for all, and is saved once the toast ends. All of them or none. */
	several: (items: ReadonlyArray<LibraryItem>, change: ManyChange, text: string) => void;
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
	// Refs
	const patchRef = useRef<((patch: Record<string, string | null>) => void) | null>(null);

	// State
	const [binning, setBinning] = useState<LibraryItem | null>(null);

	// Hooks
	const { t } = useIntl();
	const client = useQueryClient();
	const [, patchParams] = useUrlParams();

	// Effects
	// The address setter is a new one after each change of the address, and `edits` has to stay the same object.
	useEffect(() => {
		patchRef.current = patchParams;
	}, [patchParams]);

	// Memoized Constants
	const { edits, forget } = useMemo(() => {
		const { queryKey } = libraryListOptions(mode);

		function show(seriesId: number, next: Partial<LibraryItem>): void {
			client.setQueryData(queryKey, (prev) => prev?.map((item) => (item.seriesId === seriesId ? { ...item, ...next } : item)));
			client.setQueryData(seriesDetailOptions(mode, seriesId).queryKey, (prev) =>
				prev?.inLibrary ? { ...prev, series: { ...prev.series, title: next.title ?? prev.series.title }, inLibrary: { ...prev.inLibrary, ...next } } : prev,
			);
		}

		/** Shows series in a category at these places, or out of it (`null`). */
		function showPlaces(id: number, places: ReadonlyMap<number, number | null>): void {
			function lay(item: LibraryItem): LibraryItem {
				const place = places.get(item.seriesId);
				return place === undefined ? item : placed(item, id, place);
			}
			client.setQueryData(queryKey, (prev) => prev?.map(lay));
			for (const seriesId of places.keys())
				client.setQueryData(seriesDetailOptions(mode, seriesId).queryKey, (prev) => (prev?.inLibrary ? { ...prev, inLibrary: lay(prev.inLibrary) } : prev));
		}

		function failed(name: string, cause: unknown): void {
			void client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
			showToast({ key: "library-edit", tone: "error", text: t("library.edit.failed", { name, error: ipcMessage(cause, t("undo.failed")) }) });
		}

		async function change(item: LibraryItem, next: LibraryChange): Promise<void> {
			const { title, tags, ...rest } = next;
			show(item.seriesId, {
				...rest,
				...(tags && { tags: [...tags] }),
				...(title !== undefined && { titleUser: title, title: title ?? anilistTitle(item) }),
			});
			try {
				await settle(item.seriesId);
				show(item.seriesId, await librarySet(item.seriesId, next));
			} catch (cause) {
				failed(item.title, cause);
			}
		}

		function forgetSeries(seriesId: number): void {
			client.setQueryData(queryKey, (prev) => prev?.filter((item) => item.seriesId !== seriesId));
			client.setQueryData(seriesDetailOptions(mode, seriesId).queryKey, (prev) => prev && { ...prev, inLibrary: null });
		}

		/** Shows a change now and saves it when its toast ends. The toast's Undo drops it, and then nothing was ever sent. */
		function wait({ ids, change: next }: Pick<Waiting, "ids" | "change">, toast: Pick<ToastInput, "key" | "text" | "hides">, save: () => Promise<void>): void {
			let end = (): void => undefined;
			const done = new Promise<void>((resolve) => {
				end = resolve;
			});
			function over(): void {
				dropWaiting(one);
				end();
			}
			const id = showToast({ ...toast, undo: over, commit: () => save().finally(over) });
			const one: Waiting = { ids, change: next, toast: id, done };
			addWaiting(one);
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
			change: (item, next) => void change(item, next),
			setDone: (item, done) => {
				const { seriesId, title } = item;
				showToast({
					key: `done-${seriesId}`,
					text: t("library.edit.done", { mode, name: title, count: done }),
					hides: [doneKey(seriesId, done)],
					undo: () => undefined,
					commit: async () => {
						await unitsSetDone(seriesId, done).catch((cause: unknown) => failed(title, cause));
						await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
					},
				});
			},
			setProgress: (item, { done, ...next }) => {
				const { seriesId, title } = item;
				const counted = done !== item.done;
				const toast = { key: `done-${seriesId}`, text: t("series.progress.saved", { name: title }), hides: counted ? [doneKey(seriesId, done)] : [] };
				wait({ ids: new Set([seriesId]), change: { progress: { done, ...next } } }, toast, async () => {
					try {
						// The count first: it moves the shelf and the dates by itself, and what the window said about them comes after.
						if (counted) await unitsSetDone(seriesId, done);
						await librarySet(seriesId, next);
					} catch (cause) {
						failed(title, cause);
					}
					await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
				});
			},
			setCover: (item, cover) => {
				const { seriesId, title } = item;
				const text = t(cover ? "library.cover.saved" : "library.cover.returned", { name: title });
				wait({ ids: new Set([seriesId]), change: { cover } }, { key: `cover-${seriesId}`, text }, async () => {
					try {
						await seriesCoverSet(seriesId, cover?.image ?? null, cover?.color);
						await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
					} catch (cause) {
						failed(title, cause);
					}
				});
			},
			open: (seriesId) => patchRef.current?.({ edit: String(seriesId), look: null }),
			share: (seriesId) => patchRef.current?.({ share: String(seriesId), look: null }),
			look: (seriesId) => patchRef.current?.({ look: String(seriesId) }),
			setScore: (item, score) => void change(item, { score }),
			setFavorite: async (item, on) => {
				show(item.seriesId, { favorite: on ? Number.MAX_SAFE_INTEGER : null });
				client.setQueryData(seriesDetailOptions(mode, item.seriesId).queryKey, (prev) => prev && { ...prev, favorite: on });
				try {
					await settle(item.seriesId);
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
			putIn: (items, { id, name }, on) => {
				const touched = items.filter((item) => isIn(item, id) !== on);
				const ids = touched.map(({ seriesId }) => seriesId);
				const [first] = touched;
				if (!first) return;
				// Undo gives back the places too.
				const before = inCategory(client.getQueryData(queryKey) ?? [], id).map(({ seriesId }) => seriesId);
				const key = `category-put-${id}-${ids.join("-")}`;
				const save = (now: boolean): Promise<unknown> => {
					showPlaces(id, new Map(ids.map((one, place) => [one, now ? Number.MAX_SAFE_INTEGER - ids.length + place : null])));
					return categoryPut(id, ids, now);
				};
				const lost = (cause: unknown): void => failed(name, cause);
				dismissToast(key);
				save(on).catch(lost);
				if (on && touched.length === 1) return;
				showToast({
					key,
					text: t(on ? "library.cat.put" : "library.cat.out", { count: touched.length, title: first.title, name }),
					undo: () => void (on ? save(false) : save(true).then(() => categoryArrange(id, before))).catch(lost),
				});
			},
			arrange: ({ id, name }, seriesIds) => {
				showPlaces(id, new Map(seriesIds.map((one, place) => [one, place])));
				categoryArrange(id, seriesIds).catch((cause: unknown) => failed(name, cause));
			},
			setApart: ({ seriesId, title }, apart) => {
				const save = async (now: boolean): Promise<void> => {
					show(seriesId, { apart: now });
					try {
						await franchiseSet(seriesId, { apart: now });
						await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
					} catch (cause) {
						failed(title, cause);
					}
				};
				void save(apart);
				showToast({
					key: `apart-${seriesId}`,
					text: t(apart ? "library.stack.apart.did" : "library.stack.apart.undid", { name: title }),
					undo: () => void save(!apart),
				});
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
			several: (items, next, text) => {
				const ids = items.map(({ seriesId }) => seriesId);
				const hides = next.remove ? ids.map((id) => `series-${id}`) : [];
				wait({ ids: new Set(ids), change: next }, { key: "library-several", text, hides }, async () => {
					try {
						const saved = await librarySetMany(ids, next);
						if (next.remove) for (const id of ids) forgetSeries(id);
						else for (const item of saved) show(item.seriesId, item);
					} catch (cause) {
						failed(t("library.several.count", { count: ids.length }), cause);
					}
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
