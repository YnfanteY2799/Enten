import { LIBRARY_KEY, duplicatesClean, duplicatesKeep, duplicatesOptions, libraryScan, type Cleaned, type Duplicate } from "@/api/Library/index.ts";
import { NO_MARKS, bySeries, markedOf, proposed, toggleMark, type DuplicateSeries, type Marks } from "./duplicates.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useCallback, useMemo, useState } from "react";

import type { LibraryItem } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type UseDuplicates = {
	/** Still being asked. */
	loading: boolean;
	/** What can go, by series. */
	offered: ReadonlyArray<DuplicateSeries>;
	/** What the user keeps on purpose. */
	kept: ReadonlyArray<DuplicateSeries>;
	/** By series, so that a press draws only its own again. */
	marks: ReadonlyMap<number, Marks>;
	/** The files that go to the bin, and how much they are. */
	going: { ids: ReadonlyArray<number>; bytes: number };
	busy: boolean;
	/** What the last press did. */
	cleaned: Cleaned | null;
	/** Why something did not work, in words. */
	problem: string | null;
	isSpared: (item: LibraryItem) => boolean;
	toggle: (unit: Duplicate, fileId: number) => void;
	/** Marks what Enten would, also of a favorite. */
	markOthers: (units: ReadonlyArray<Duplicate>) => void;
	keep: (unit: Duplicate, keep: boolean) => Promise<void>;
	clean: () => Promise<void>;
};

/** What `duplicates_clean` can say no with, and has words for. */
const ERRORS: ReadonlySet<string> = new Set(["last_copy", "folder_offline", "trash_failed"]);

/** The marks of these episodes of one series changed, and the others as they were. */
function withMarks(
	now: ReadonlyMap<number, Marks>,
	units: ReadonlyArray<Duplicate>,
	marked: (unit: Duplicate) => ReadonlySet<number>,
): ReadonlyMap<number, Marks> {
	const next = new Map(now);
	for (const unit of units) next.set(unit.seriesId, new Map(next.get(unit.seriesId)).set(unit.unitId, marked(unit)));
	return next;
}

/**
 * The list of *Duplicates* (F40): what is marked, *Keep both*, and sending the marked ones to the recycle bin.
 *
 * Trap: an episode stays in the part of the list where it was first seen, so *Keep both* does not take it from under the pointer.
 *
 * @example
 * ```ts
 * const { offered, marks, toggle, clean } = useDuplicates(mode, items);
 * ```
 */
export default function useDuplicates(mode: Mode, items: ReadonlyArray<LibraryItem>): UseDuplicates {
	// State
	const [marks, setMarks] = useState<ReadonlyMap<number, Marks>>(new Map());
	/** Whether an episode was kept before the user changed that here. */
	const [before, setBefore] = useState<ReadonlyMap<number, boolean>>(new Map());
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { value: prefs } = useSettingsSlice("storage");
	const { data, error, isPending } = useQuery({ ...duplicatesOptions(mode), enabled: isTauriRuntime() });
	const {
		mutateAsync,
		isPending: busy,
		data: cleaned,
		reset,
	} = useMutation({
		mutationFn: duplicatesClean,
		// Also when it failed: some of the files can be gone.
		onSettled: () => client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] }),
	});

	// Memoized Constants
	const [offered, kept] = useMemo(() => {
		const units = data ?? [];
		const isKept = ({ unitId, keepBoth }: Duplicate): boolean => before.get(unitId) ?? keepBoth;
		return [
			bySeries(
				units.filter((unit) => !isKept(unit)),
				items,
			),
			bySeries(units.filter(isKept), items),
		];
	}, [data, before, items]);

	// Memoized Functions
	const isSpared = useCallback(({ favorite }: LibraryItem): boolean => favorite !== null && prefs.favourites, [prefs.favourites]);

	const markOthers = useCallback(
		(units: ReadonlyArray<Duplicate>): void => {
			reset();
			setMarks((now) => withMarks(now, units, (unit) => proposed(unit, false)));
		},
		[reset],
	);

	const toggle = useCallback(
		(unit: Duplicate, fileId: number): void => {
			const item = items.find(({ seriesId }) => seriesId === unit.seriesId);
			if (!item) return;
			reset();
			setMarks((now) => withMarks(now, [unit], () => toggleMark(unit, markedOf(unit, now.get(unit.seriesId) ?? NO_MARKS, isSpared(item)), fileId)));
		},
		[items, isSpared, reset],
	);

	const keep = useCallback(
		async (unit: Duplicate, on: boolean): Promise<void> => {
			const show = (keepBoth: boolean): void => {
				client.setQueryData(duplicatesOptions(mode).queryKey, (prev) => prev?.map((one) => (one.unitId === unit.unitId ? { ...one, keepBoth } : one)));
			};
			setProblem(null);
			reset();
			setBefore((now) => (now.has(unit.unitId) ? now : new Map(now).set(unit.unitId, unit.keepBoth)));
			show(on);
			try {
				await duplicatesKeep(unit.unitId, on);
			} catch (cause) {
				show(!on);
				setProblem(ipcMessage(cause, t("library.duplicates.failed")));
			}
		},
		[client, mode, reset, t],
	);

	// Constants
	const files = [...offered, ...kept].flatMap(({ item, units }) =>
		units.flatMap((unit) => {
			const marked = markedOf(unit, marks.get(unit.seriesId) ?? NO_MARKS, isSpared(item));
			return unit.files.filter(({ id }) => marked.has(id));
		}),
	);
	const going = { ids: files.map(({ id }) => id), bytes: files.reduce((sum, { bytes }) => sum + bytes, 0) };

	// Functions
	async function clean(): Promise<void> {
		setProblem(null);
		try {
			await mutateAsync(going.ids);
		} catch (cause) {
			const code = ipcCode(cause);
			setProblem(code && ERRORS.has(code) ? t(`library.duplicates.${code}`) : ipcMessage(cause, t("library.duplicates.failed")));
			// A file is not where it was. The list follows once that is known, with `enten:library-changed`.
			if (code === "last_copy") void libraryScan(mode).catch(() => undefined);
		}
	}

	return {
		offered,
		kept,
		marks,
		going,
		busy,
		toggle,
		clean,
		isSpared,
		markOthers,
		loading: isPending,
		cleaned: cleaned ?? null,
		keep,
		problem: problem ?? (error ? ipcMessage(error, t("library.duplicates.failed")) : null),
	};
}
