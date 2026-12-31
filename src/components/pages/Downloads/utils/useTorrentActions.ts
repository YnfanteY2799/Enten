import {
	TORRENT_LISTS_KEY,
	torrentPause,
	torrentRemove,
	torrentReorder,
	torrentResume,
	torrentSetFiles,
	torrentSetOptions,
	torrentStartNow,
	type TransferOptions,
} from "@/api/Torrents/index.ts";
import { safetyScan } from "@/api/Safety/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { keepHandOrder, removeDownload } from "./undoable.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useState } from "react";

import type { Torrent } from "@/api/Torrents/index.ts";
import type { Mode } from "@/types/common.ts";

export type TorrentActions = {
	/** Torrent whose action is running. */
	busyId: number | null;
	error: string | null;
	clearError: () => void;
	pause: (id: number) => Promise<void>;
	resume: (id: number) => Promise<void>;
	/** Takes a slot even when all of them are in use. */
	startNow: (id: number) => Promise<void>;
	/** The Safety Check once more, for one it holds. */
	checkAgain: (id: number) => Promise<void>;
	pauseMany: (ids: ReadonlyArray<number>) => Promise<void>;
	resumeMany: (ids: ReadonlyArray<number>) => Promise<void>;
	/** Leaves the list now; the real remove waits for the undo toast to run out (F170). */
	remove: (id: number, deleteFiles: boolean, name: string) => void;
	setOptions: (id: number, options: TransferOptions) => Promise<void>;
	setFiles: (id: number, selected: Array<number>) => Promise<void>;
	/** Queued torrents, front of the line first. */
	reorder: (ids: Array<number>) => Promise<void>;
};

/**
 * Pause, resume, remove and file picks for one torrent at a time, with a shared busy id and error.
 *
 * Trap: in the browser preview every action succeeds and changes nothing.
 *
 * @example
 * ```ts
 * const actions = useTorrentActions(refreshList);
 * void actions.pause(torrent.id);
 * ```
 */
export default function useTorrentActions(mode: Mode, onChanged: () => void): TorrentActions {
	// State
	const [busyId, setBusyId] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const queryClient = useQueryClient();

	// Functions
	async function run(id: number | null, work: () => Promise<unknown>): Promise<boolean> {
		if (!isTauriRuntime()) return true;
		setBusyId(id);
		setError(null);
		try {
			await work();
			return true;
		} catch (cause) {
			setError(ipcMessage(cause, t("downloads.error.action")));
			return false;
		} finally {
			setBusyId(null);
			// After a failure too: a new order is on screen before the engine accepts it.
			onChanged();
		}
	}

	/** One after the other, in the order given: every pause frees a slot, and the engine fills it. One that fails does not hold back the rest. */
	async function runMany(ids: ReadonlyArray<number>, work: (id: number) => Promise<unknown>): Promise<void> {
		await run(null, async () => {
			const failures: Array<unknown> = [];
			for (const id of ids) await work(id).catch((cause: unknown) => failures.push(cause));
			if (failures.length > 0) throw failures[0];
		});
	}

	async function pause(id: number): Promise<void> {
		await run(id, () => torrentPause(id));
	}

	async function resume(id: number): Promise<void> {
		await run(id, () => torrentResume(id));
	}

	async function startNow(id: number): Promise<void> {
		await run(id, () => torrentStartNow(id));
	}

	async function checkAgain(id: number): Promise<void> {
		await run(id, () => safetyScan({ torrentId: id }));
	}

	async function pauseMany(ids: ReadonlyArray<number>): Promise<void> {
		await runMany(ids, torrentPause);
	}

	async function resumeMany(ids: ReadonlyArray<number>): Promise<void> {
		await runMany(ids, torrentResume);
	}

	function remove(id: number, deleteFiles: boolean, name: string): void {
		removeDownload({
			key: `torrent-${id}`,
			name,
			t,
			remove: async () => {
				if (isTauriRuntime()) await torrentRemove(id, deleteFiles);
			},
			forget: () => {
				queryClient.setQueriesData<Array<Torrent>>({ queryKey: TORRENT_LISTS_KEY }, (rows) => rows?.filter((row) => row.id !== id));
				onChanged();
			},
		});
	}

	async function setOptions(id: number, options: TransferOptions): Promise<void> {
		await run(id, () => torrentSetOptions(id, options));
	}

	async function setFiles(id: number, selected: Array<number>): Promise<void> {
		await run(id, () => torrentSetFiles(id, selected));
	}

	// A move by hand switches the queue order to Mine on the backend; the settings shown follow.
	async function reorder(ids: Array<number>): Promise<void> {
		await run(null, async () => {
			await torrentReorder(ids);
			keepHandOrder(mode, t);
		});
	}

	return {
		busyId,
		error,
		checkAgain,
		pause,
		resume,
		startNow,
		pauseMany,
		resumeMany,
		remove,
		setOptions,
		setFiles,
		reorder,
		clearError: () => setError(null),
	};
}
