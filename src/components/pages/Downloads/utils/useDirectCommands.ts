import { DIRECT_LISTS_KEY, directMoveFirst, directPause, directRemove, directResume } from "@/api/Direct/index.ts";
import { safetyScan } from "@/api/Safety/index.ts";
import useMarkBad from "@/components/ui/safety/utils/useMarkBad.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { keepHandOrder, removeDownload } from "./undoable.ts";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import revealFiles from "./revealFiles.ts";
import { useState } from "react";

import type { DirectList, DirectTransfer } from "@/api/Direct/index.ts";
import type { DirectQueue } from "./useDirectQueue.ts";
import type { Mode } from "@/types/common.ts";

/** Everything the row of a direct download can do. */
export type DirectCommands = {
	/** The one whose action is running. */
	busyId: number | null;
	error: string | null;
	/** The one about to be removed. */
	removing: DirectTransfer | null;
	pause: (id: number) => void;
	resume: (id: number) => void;
	/** The Safety Check once more, for one it holds. */
	checkAgain: (id: number) => void;
	/** *This file is bad* (F121), with an Undo. */
	markBad: (id: number, name: string) => void;
	moveFirst: (id: number) => void;
	openFolder: (transfer: DirectTransfer) => void;
	copy: (text: string) => void;
	/** Asks first. */
	askRemove: (id: number | null) => void;
	/** Leaves the list now; the real remove waits for the undo toast to run out (F170). */
	remove: (id: number, deleteFile: boolean, name: string) => void;
};

/**
 * Pause, resume, remove and the rest for files that come straight from a host.
 *
 * Trap: in the browser preview every action succeeds and changes nothing.
 *
 * @example
 * ```ts
 * const commands = useDirectCommands(direct);
 * commands.pause(transfer.id);
 * ```
 */
export default function useDirectCommands(mode: Mode, queue: DirectQueue): DirectCommands {
	// State
	const [busyId, setBusyId] = useState<number | null>(null);
	const [removingId, setRemovingId] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const queryClient = useQueryClient();
	const markBad = useMarkBad();

	// Functions
	async function run(id: number, work: (id: number) => Promise<unknown>): Promise<void> {
		if (!isTauriRuntime()) return;
		setBusyId(id);
		setError(null);
		try {
			await work(id);
		} catch (cause) {
			setError(ipcMessage(cause, t("downloads.error.action")));
		} finally {
			setBusyId(null);
			queue.refresh();
		}
	}

	return {
		busyId,
		error,
		askRemove: setRemovingId,
		removing: queue.transfers.find((row) => row.id === removingId) ?? null,
		pause: (id) => void run(id, directPause),
		resume: (id) => void run(id, directResume),
		checkAgain: (id) => void run(id, () => safetyScan({ directId: id })),
		markBad: (id, name) => markBad({ directId: id }, name, { key: `direct-${id}`, forget: queue.refresh }),
		moveFirst: (id) =>
			void run(id, async () => {
				await directMoveFirst(id);
				keepHandOrder(mode, t);
			}),
		remove: (id, deleteFile, name) =>
			removeDownload({
				key: `direct-${id}`,
				name,
				t,
				remove: async () => {
					if (isTauriRuntime()) await directRemove(id, deleteFile);
				},
				forget: () => {
					queryClient.setQueriesData<DirectList>({ queryKey: DIRECT_LISTS_KEY }, (list) =>
						list ? { ...list, transfers: list.transfers.filter((row) => row.id !== id) } : list,
					);
					queue.refresh();
				},
			}),
		copy: (text) => void navigator.clipboard.writeText(text).catch(() => undefined),
		openFolder: ({ folder }) => void revealFiles(folder, t("downloads.folder.missing")),
	};
}
