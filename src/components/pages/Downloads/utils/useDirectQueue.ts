import { useHiddenKeys } from "@/stores/undoStore.ts";
import { directList, type DirectHold, type DirectList, type DirectStats, type DirectTransfer } from "@/api/Direct/index.ts";
import { isWaitingForSpace, sortQueue, type ReleaseName } from "./queueOrder.ts";
import { DEMO_DIRECT, tabCounts, tabMatches, type DownloadsTab } from "./index.ts";
import { useTransfersStore } from "@/stores/transfersStore.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import useReleaseNames from "./useReleaseNames.ts";
import { useMemo } from "react";

import type { Mode } from "@/types/common.ts";

const NOTHING: DirectList = { hold: null, transfers: [] };

export type DirectQueue = {
	/** Everything of this mode, what arrives first. */
	transfers: Array<DirectTransfer>;
	/** The rows of the open tab. */
	rows: Array<DirectTransfer>;
	/** Why nothing may run right now. */
	hold: DirectHold | null;
	stats: Record<number, DirectStats>;
	/** Series and episode by file name. */
	names: Record<string, ReleaseName>;
	/** How many files start before a queued one, by id. */
	ahead: Record<number, number>;
	counts: Record<DownloadsTab, number>;
	refresh: () => void;
};

/**
 * The files of one mode that come straight from a host, with their live speed.
 *
 * Trap: the ids are their own. File 3 and torrent 3 are different downloads.
 *
 * @example
 * ```ts
 * const direct = useDirectQueue({ mode, tab });
 * ```
 */
export default function useDirectQueue({ mode, tab }: { mode: Mode; tab: DownloadsTab }): DirectQueue {
	// Hooks
	const queryClient = useQueryClient();
	const stats = useTransfersStore((state) => state.directStats);
	const hidden = useHiddenKeys();
	const { data = NOTHING } = useQuery({
		queryKey: ["direct-list", mode],
		queryFn: async (): Promise<DirectList> => (isTauriRuntime() ? directList(mode) : DEMO_DIRECT),
	});

	// Memoized Constants
	// Removed, waiting for its undo toast to run out.
	const shown = useMemo(() => data.transfers.filter((row) => !hidden.has(`direct-${row.id}`)), [data, hidden]);
	const rawNames = useMemo(() => shown.map((row) => row.name), [shown]);
	const names = useReleaseNames(rawNames, mode);
	const transfers = useMemo(() => sortQueue(shown, stateOf), [shown]);
	const rows = useMemo(() => transfers.filter((row) => tab === "direct" || tabMatches(tab, row, row.state)), [transfers, tab]);
	const counts = useMemo(() => ({ ...tabCounts(transfers, stateOf), direct: transfers.length }), [transfers]);
	const ahead = useMemo(() => {
		const line = transfers.filter((row) => row.state === "queued" && !isWaitingForSpace(row));
		return Object.fromEntries(line.map((row, place) => [row.id, place]));
	}, [transfers]);

	useTauriEvent("enten:direct-event", refresh);

	// Functions
	function refresh(): void {
		void queryClient.invalidateQueries({ queryKey: ["direct-list", mode] });
	}

	return { transfers, rows, hold: data.hold, stats, names, ahead, counts, refresh };
}

function stateOf(transfer: DirectTransfer): DirectTransfer["state"] {
	return transfer.state;
}
