import { readerMark, readerMarks, type NovelMark, type NovelSpot, type ReaderSession } from "@/api/Reader/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { dismissToast, showToast } from "@/stores/undoStore.ts";
import { useEffect, useEffectEvent, useState } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

const TOAST = "reader-mark";

type Marks = {
	/** In the order of the book. `null`: a book that is no volume of a series cannot have any. */
	marks: ReadonlyArray<NovelMark> | null;
	add: (spot: NovelSpot) => void;
	/** With *Undo*, as long as the book is open. */
	remove: (mark: NovelMark) => void;
};

/**
 * The bookmarks of the volume that is read.
 *
 * @example
 * ```ts
 * const { marks, add, remove } = useMarks(session);
 * ```
 */
export default function useMarks({ session, unit }: ReaderSession): Marks {
	// State
	const [marks, setMarks] = useState<ReadonlyArray<NovelMark>>([]);

	// Hooks
	const t = useT();

	// Constants
	const unitId = unit?.id ?? null;

	// Functions
	function failed(cause: unknown): void {
		showToast({ key: TOAST, tone: "error", text: ipcMessage(cause, t("undo.failed")) });
	}

	async function put(spot: NovelSpot, on: boolean): Promise<boolean> {
		try {
			setMarks(await readerMark(session, spot, on));
			return true;
		} catch (cause) {
			failed(cause);
			return false;
		}
	}

	async function remove(mark: NovelMark): Promise<void> {
		if (await put(mark, false)) showToast({ key: TOAST, text: t("reader.novel.unmarked"), undo: () => void put(mark, true) });
	}

	// Memoized Functions
	const load = useEffectEvent(async (id: number, isStale: () => boolean): Promise<void> => {
		try {
			const found = await readerMarks(id);
			if (!isStale()) setMarks(found);
		} catch (cause) {
			if (!isStale()) failed(cause);
		}
	});

	// Effects
	useEffect(() => {
		if (unitId === null || !isTauriRuntime()) return;
		let stale = false;
		void load(unitId, () => stale);
		return (): void => {
			stale = true;
		};
	}, [unitId]);

	useEffect(() => {
		// Undo needs the book.
		return (): void => dismissToast(TOAST);
	}, []);

	return { marks: unitId === null ? null : marks, add: (spot) => void put(spot, true), remove: (mark) => void remove(mark) };
}
