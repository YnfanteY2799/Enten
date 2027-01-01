import { LIBRARY_KEY, libraryLeaveOut, libraryLeftOutOptions, libraryMatch, libraryUnsortedOptions } from "@/api/Library/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { groupUnsorted, idOf, type UnsortedGroup } from "./unsorted.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { refOf } from "@/utils/functions/seriesRef.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

/** These files are this series. */
export type Pick = { group: UnsortedGroup; series: SeriesCard };

type Unsorted = {
	groups: ReadonlyArray<UnsortedGroup>;
	/** Those whose pick is being saved, by `idOf`. */
	busy: ReadonlySet<number>;
	pending: boolean;
	error: unknown;
	retry: () => void;
	/** Saves the picks one after the other. A name leaves the list as soon as its own is saved. */
	assign: (picks: ReadonlyArray<Pick>) => Promise<void>;
	/** The names that are no series. */
	leftOut: ReadonlyArray<UnsortedGroup>;
	/** *Not a series*, with an Undo. All of them or none. */
	leave: (groups: ReadonlyArray<UnsortedGroup>) => Promise<void>;
	/** Asks about them again. */
	putBack: (groups: ReadonlyArray<UnsortedGroup>) => Promise<void>;
};

const EMPTY: ReadonlyArray<never> = [];
const fileIds = (groups: ReadonlyArray<UnsortedGroup>): ReadonlyArray<number> => groups.flatMap(({ files }) => files.map(({ file }) => file.id));
const plus = (set: ReadonlySet<number>, ids: ReadonlyArray<number>): ReadonlySet<number> => new Set([...set, ...ids]);
const minus = (set: ReadonlySet<number>, ids: ReadonlyArray<number>): ReadonlySet<number> => {
	const left = new Set(set);
	for (const id of ids) left.delete(id);
	return left;
};

/**
 * The files of a mode that need a series, by the name they go by, and *Pick series* for one name or many.
 *
 * Trap: each row waits for its own pick only, so the next one can be pressed meanwhile. One mutation for the page would hold all of them.
 *
 * @example
 * ```ts
 * const { groups, busy, assign } = useUnsorted("anime");
 * void assign([{ group, series }]);
 * ```
 */
export default function useUnsorted(mode: Mode): Unsorted {
	// State
	const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
	/** Files that have their series, until the list that still has them is read again. */
	const [done, setDone] = useState<ReadonlySet<number>>(new Set());

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const navigate = useNavigate();
	const { data, error, isPending, refetch } = useQuery({ ...libraryUnsortedOptions(mode), enabled: isTauriRuntime() });

	const { data: apart = EMPTY } = useQuery({ ...libraryLeftOutOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const leftOut = useMemo(() => groupUnsorted(apart), [apart]);
	const groups = useMemo(() => groupUnsorted((data ?? []).filter(({ file }) => !done.has(file.id))), [data, done]);

	// Memoized Functions
	// Stable, so that a tick does not draw every row again.
	const tell = useCallback(
		(linked: number, series: ReadonlyMap<number, string>, failed: ReadonlyArray<string>, cause: unknown): void => {
			const [only, ...more] = series;
			if (only) {
				const [seriesId, name] = only;
				showToast({
					key: "library-match",
					tone: "done",
					text:
						more.length > 0 ? t("library.unsorted.linkedMany", { count: linked, series: series.size }) : t("library.unsorted.linked", { count: linked, name }),
					action: more.length > 0 ? undefined : { label: t("library.unsorted.open"), run: () => void navigate(`/Series/${String(seriesId)}`) },
				});
			}
			if (failed.length > 0) {
				const why = ipcMessage(cause, t("library.unsorted.failed"));
				showToast({
					key: "library-match-failed",
					tone: "error",
					seconds: 8,
					wrap: true,
					text: t("library.unsorted.failedFor", { count: failed.length, name: failed[0] ?? "", why }),
				});
			}
		},
		[navigate, t],
	);

	const assign = useCallback(
		async (picks: ReadonlyArray<Pick>): Promise<void> => {
			const settled: Array<number> = [];
			const failed: Array<string> = [];
			const series = new Map<number, string>();
			let [linked, cause]: [number, unknown] = [0, null];
			setBusy((now) =>
				plus(
					now,
					picks.map(({ group }) => idOf(group)),
				),
			);
			for (const { group, series: to } of picks) {
				const ids = group.files.map(({ file }) => file.id);
				try {
					const matched = await libraryMatch(mode, ids, refOf(to));
					linked += matched.linked;
					series.set(matched.seriesId, to.title);
					settled.push(...ids);
					setDone((now) => plus(now, ids));
				} catch (thrown) {
					cause = thrown;
					failed.push(group.title);
				} finally {
					setBusy((now) => minus(now, [idOf(group)]));
				}
			}
			tell(linked, series, failed, cause);
			if (settled.length === 0) return;
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
			setDone((now) => minus(now, settled));
		},
		[client, mode, tell],
	);

	const putBack = useCallback(
		async (back: ReadonlyArray<UnsortedGroup>): Promise<void> => {
			try {
				await libraryLeaveOut(mode, fileIds(back), false);
			} catch (cause) {
				showToast({ key: "library-leave", tone: "error", text: ipcMessage(cause, t("library.unsorted.leave.failed")) });
			}
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
		},
		[client, mode, t],
	);

	const leave = useCallback(
		async (gone: ReadonlyArray<UnsortedGroup>): Promise<void> => {
			const [rows, ids] = [gone.map(idOf), fileIds(gone)];
			setBusy((now) => plus(now, rows));
			try {
				await libraryLeaveOut(mode, ids, true);
				setDone((now) => plus(now, ids));
				showToast({
					key: "library-leave",
					text: t("library.unsorted.leave.done", { count: gone.length, name: gone[0]?.title ?? "" }),
					undo: () => void putBack(gone),
				});
				await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
			} catch (cause) {
				showToast({ key: "library-leave", tone: "error", text: ipcMessage(cause, t("library.unsorted.leave.failed")) });
			} finally {
				setBusy((now) => minus(now, rows));
				setDone((now) => minus(now, ids));
			}
		},
		[client, mode, putBack, t],
	);

	return { leftOut, leave, putBack, groups, busy, pending: isPending, error: data ? null : error, retry: () => void refetch(), assign };
}
