import { LIBRARY_KEY, tidyOptions, tidyRun, type TidyFile, type TidyUndo } from "@/api/Library/index.ts";
import { ipcCode, ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import undoTidy from "@/components/session/parts/library/undoTidy.ts";
import { useLibraryBusy } from "@/stores/libraryJobStore.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useCallback, useMemo, useState } from "react";

import type { Mode } from "@/types/common.ts";

export type TidySeries = { seriesId: number; title: string; files: ReadonlyArray<TidyFile> };

/** "2" goes before "10". */
const names = new Intl.Collator(undefined, { numeric: true });

/** The lines whose tick is not the one they came with. */
export const AS_THEY_CAME: ReadonlySet<number> = new Set();

export const isTicked = ({ fileId, ticked, locked }: TidyFile, flipped: ReadonlySet<number>): boolean => locked === null && ticked !== flipped.has(fileId);

/** By series, in the order of their names. */
function bySeries(files: ReadonlyArray<TidyFile>): ReadonlyArray<TidySeries> {
	const groups = new Map<number, { seriesId: number; title: string; files: Array<TidyFile> }>();
	for (const file of files) {
		const group = groups.get(file.seriesId);
		if (group) group.files.push(file);
		else groups.set(file.seriesId, { seriesId: file.seriesId, title: file.title, files: [file] });
	}
	for (const group of groups.values()) group.files.sort((a, b) => names.compare(a.to, b.to));
	return [...groups.values()].sort((a, b) => names.compare(a.title, b.title));
}

type UseTidy = {
	loading: boolean;
	groups: ReadonlyArray<TidySeries>;
	/** By series: a press draws only its own again. */
	flipped: ReadonlyMap<number, ReadonlySet<number>>;
	/** The files the button is about. The extras of a series are one line and several files. */
	count: number;
	/** Every line that can be ticked is. `null`: there is none. */
	all: boolean | null;
	tickAll: () => void;
	/** Some lines came without a tick because they are the user's. */
	theirs: boolean;
	last: TidyUndo | null;
	busy: boolean;
	problem: string | null;
	tick: (files: ReadonlyArray<TidyFile>, on: boolean) => void;
	rename: () => Promise<void>;
	/** Of the last time. */
	undo: () => Promise<void>;
};

/**
 * The list of *Tidy names* (D-88): what would be called something else, which lines are ticked, and starting it.
 *
 * @example
 * ```ts
 * const { groups, count, rename } = useTidy("anime", null, close);
 * ```
 */
export default function useTidy(mode: Mode, seriesIds: ReadonlyArray<number> | null, onStarted: () => void): UseTidy {
	// State
	const [flipped, setFlipped] = useState<UseTidy["flipped"]>(new Map());
	const [sending, setSending] = useState<boolean>(false);
	const [problem, setProblem] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const client = useQueryClient();
	const running = useLibraryBusy();
	const { data, error, isFetching } = useQuery({ ...tidyOptions(mode, seriesIds), enabled: isTauriRuntime() });

	// Memoized Constants
	const groups = useMemo(() => bySeries(data?.files ?? []), [data]);

	// Memoized Functions
	const say = useCallback(
		(cause: unknown): string => (ipcCode(cause) === "job_running" ? t("library.tidy.job_running") : ipcMessage(cause, t("undo.failed"))),
		[t],
	);

	const tick = useCallback((files: ReadonlyArray<TidyFile>, on: boolean): void => {
		setFlipped((now) => {
			const next = new Map(now);
			for (const { fileId, seriesId, ticked, locked } of files) {
				if (locked !== null) continue;
				const own = new Set(next.get(seriesId));
				if (ticked === on) own.delete(fileId);
				else own.add(fileId);
				next.set(seriesId, own);
			}
			return next;
		});
	}, []);

	// Constants
	const files = groups.flatMap((group) => group.files);
	const chosen = files.filter((file) => isTicked(file, flipped.get(file.seriesId) ?? AS_THEY_CAME));

	const can = files.filter(({ locked }) => locked === null);
	const all = can.length > 0 ? chosen.length === can.length : null;

	// Functions
	async function rename(): Promise<void> {
		setSending(true);
		setProblem(null);
		try {
			await tidyRun(chosen.map(({ fileId }) => fileId));
			onStarted();
		} catch (cause) {
			setProblem(say(cause));
		}
		setSending(false);
	}

	async function undo(): Promise<void> {
		setSending(true);
		setProblem(null);
		try {
			await undoTidy(t);
			await client.invalidateQueries({ queryKey: [LIBRARY_KEY] });
		} finally {
			setSending(false);
		}
	}

	return {
		all,
		tick,
		undo,
		groups,
		rename,
		flipped,
		tickAll: (): void => tick(can, !all),
		loading: isFetching && !data,
		last: data?.undo ?? null,
		busy: sending || running,
		count: chosen.reduce((sum, file) => sum + file.count, 0),
		theirs: files.some(({ ticked, locked }) => !ticked && locked === null),
		problem: problem ?? (error ? say(error) : running && !sending ? t("library.tidy.job_running") : null),
	};
}
