import { LIBRARY_KEY, lostForget, lostOptions, lostRestore, type LibraryItem, type LostFile } from "@/api/Library/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { canReturn, findPath, lostBySeries, lostKind, type LostSeries } from "./lost.ts";
import { showToast, useHiddenKeys } from "@/stores/undoStore.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router";

import type { Mode } from "@/types/common.ts";

export const NONE: ReadonlySet<number> = new Set();
/** What `lost_restore` can say no with, and has words for. */
const ERRORS: ReadonlySet<string> = new Set(["disk_reserve", "restore_busy"]);

const lostKey = (id: number): string => `lost-${id}`;

/**
 * The files of a mode that are gone, without the ones that were just taken off the list.
 *
 * @example
 * ```ts
 * const { files } = useLostFiles("anime");
 * ```
 */
export function useLostFiles(mode: Mode): { files: ReadonlyArray<LostFile>; loading: boolean; error: unknown } {
	// Hooks
	const hidden = useHiddenKeys();
	const { data, error, isPending } = useQuery({ ...lostOptions(mode), enabled: isTauriRuntime() });

	// Memoized Constants
	const files = useMemo(() => (data ?? []).filter(({ file }) => !hidden.has(lostKey(file.id))), [data, hidden]);

	return { files, error, loading: isPending };
}

type UseLost = {
	loading: boolean;
	groups: ReadonlyArray<LostSeries>;
	/** Those that were unmarked, by series: a press draws only its own again. */
	left: ReadonlyMap<number, ReadonlySet<number>>;
	marked: ReadonlyArray<LostFile>;
	/** The marked ones *Get back* is about. */
	returning: ReadonlyArray<LostFile>;
	busy: boolean;
	/** The files of each series that need another release, after *Get back* with more than one such series. */
	toFind: ReadonlyMap<number, ReadonlyArray<LostFile>>;
	/** What the last press did. */
	said: string | null;
	problem: string | null;
	/** Marks these files, or takes the mark away. */
	mark: (files: ReadonlyArray<LostFile>, on: boolean) => void;
	getBack: () => Promise<void>;
	/** *I deleted them*: off the list, with an undo. */
	forget: () => void;
	/** Opens *Get missing* of a series with what it needs. */
	find: (seriesId: number) => Promise<void>;
};

/**
 * The list of lost files (F60): which are marked, getting them back, and taking them off the list.
 *
 * Trap: a file that needs another release cannot be got from here. *Get missing* belongs to one series, so with one it opens at once, and
 * with several each gets a button.
 *
 * @example
 * ```ts
 * const { groups, marked, getBack, forget } = useLost(mode, items, close);
 * ```
 */
export default function useLost(mode: Mode, items: ReadonlyArray<LibraryItem>, onClose: () => void): UseLost {
	// State
	const [left, setLeft] = useState<UseLost["left"]>(new Map());
	const [toFind, setToFind] = useState<UseLost["toFind"]>(new Map());
	const [busy, setBusy] = useState<boolean>(false);
	const [said, setSaid] = useState<string | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const client = useQueryClient();
	const { files, error, loading } = useLostFiles(mode);

	// Memoized Constants
	const groups = useMemo(() => lostBySeries(files, items), [files, items]);

	// Memoized Functions
	const fail = useCallback(
		(cause: unknown): void => {
			const code = ipcCode(cause);
			setProblem(code && ERRORS.has(code) ? t(`library.lost.${code}`) : ipcMessage(cause, t("library.lost.failed")));
		},
		[t],
	);

	const mark = useCallback((changed: ReadonlyArray<LostFile>, on: boolean): void => {
		setSaid(null);
		setLeft((now) => {
			const next = new Map(now);
			for (const { file, seriesId } of changed) {
				const own = new Set(next.get(seriesId));
				if (on) own.delete(file.id);
				else own.add(file.id);
				next.set(seriesId, own);
			}
			return next;
		});
	}, []);

	const find = useCallback(
		async (seriesId: number): Promise<void> => {
			setProblem(null);
			try {
				const { search } = await lostRestore((toFind.get(seriesId) ?? []).map(({ file }) => file.id));
				void navigate(findPath(seriesId, search));
			} catch (cause) {
				fail(cause);
			}
		},
		[toFind, navigate, fail],
	);

	// Constants
	const marked = groups.flatMap((group) => group.files).filter(({ file, seriesId }) => !left.get(seriesId)?.has(file.id));
	// What *Find a release* is offered for already is not asked for again.
	const returning = marked.filter((one) => canReturn(one) && !(one.from === "search" && toFind.has(one.seriesId)));

	// Functions
	async function getBack(): Promise<void> {
		const elsewhere = lostBySeries(
			returning.filter(({ from }) => from === "search"),
			items,
		);
		const asked = returning.filter(({ from }) => from === "torrent");
		setBusy(true);
		setSaid(null);
		setProblem(null);
		try {
			const { started, search } = await lostRestore(returning.map(({ file }) => file.id));
			if (started > 0) showToast({ key: "lost-back", tone: "done", text: t("library.lost.started", { count: started, kind: lostKind(asked) }) });
			if (started < asked.length) setProblem(t("library.lost.refused", { count: asked.length - started }));
			else if (elsewhere.length === 0) onClose();
			const [only] = elsewhere;
			if (only && elsewhere.length === 1 && started === asked.length) void navigate(findPath(only.item.seriesId, search));
			else if (only) {
				setToFind(new Map(elsewhere.map(({ item, files: own }) => [item.seriesId, own])));
				setSaid(t("library.lost.elsewhere"));
			}
		} catch (cause) {
			fail(cause);
		}
		setBusy(false);
		await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
	}

	function forget(): void {
		const ids = marked.map(({ file }) => file.id);
		const all = marked.length === files.length;
		setProblem(null);
		setSaid(null);
		showToast({
			key: "lost-forget",
			hides: ids.map(lostKey),
			undo: () => undefined,
			text: t("library.lost.forgot", { count: ids.length, kind: lostKind(marked) }),
			commit: async () => {
				await lostForget(ids).catch((cause: unknown) => showToast({ key: "lost-forget", tone: "error", text: ipcMessage(cause, t("library.lost.failed")) }));
				await client.invalidateQueries({ queryKey: [LIBRARY_KEY, mode] });
			},
		});
		if (all) onClose();
	}

	return {
		left,
		busy,
		said,
		mark,
		find,
		toFind,
		marked,
		forget,
		groups,
		getBack,
		loading,
		returning,
		problem: problem ?? (error ? ipcMessage(error, t("library.lost.failed")) : null),
	};
}
