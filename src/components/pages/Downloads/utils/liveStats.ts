import { useTransfersStore } from "@/stores/transfersStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useShallow } from "zustand/react/shallow";
import { DEMO_STATS, type LiveStates } from "./index.ts";
import { useMemo } from "react";

import type { Torrent, TorrentStats } from "@/api/Torrents/index.ts";
import type { DirectStats } from "@/api/Direct/index.ts";

/**
 * The live numbers of the engine, read by the part of the page that shows them.
 *
 * The engine reports once a second. A row reads its own numbers here, so that report draws the rows that changed and nothing else.
 * The page itself reads `useLiveStates`, which only changes when a download starts, stops or changes state.
 *
 * Trap: this leans on `transfersStore` keeping the same object for a row that did not change. A selector here must hand out what the
 * store holds, never a new object.
 */

/**
 * The state of every torrent that runs, by id. The same object until one of them changes state, comes or goes.
 *
 * @example
 * ```ts
 * const states = useLiveStates();
 * liveState(torrent, states[torrent.id]);
 * ```
 */
export function useLiveStates(): LiveStates {
	// Hooks
	const signature = useTransfersStore((store) =>
		Object.values(store.stats)
			.map(({ id, state }) => `${id}:${state}`)
			.join(),
	);

	// Memoized Constants
	return useMemo((): LiveStates => {
		if (!isTauriRuntime()) return DEMO_STATS;
		const states: Record<number, Pick<TorrentStats, "state">> = {};
		if (signature === "") return states;
		for (const { id, state } of Object.values(useTransfersStore.getState().stats)) states[id] = { state };
		return states;
	}, [signature]);
}

/**
 * The live numbers of one torrent. `undefined` while it does not run.
 *
 * @example
 * ```ts
 * const stats = useTorrentStats(torrent.id);
 * ```
 */
export function useTorrentStats(id: number): TorrentStats | undefined {
	// Hooks
	const stats = useTransfersStore((store) => store.stats[id]);

	return isTauriRuntime() ? stats : DEMO_STATS[id];
}

/**
 * The live numbers of some torrents, by id: for a heading that adds them up.
 *
 * @example
 * ```ts
 * const { fraction } = summarizeRows(rows, useStatsOf(rows));
 * ```
 */
export function useStatsOf(rows: ReadonlyArray<Torrent>): Record<number, TorrentStats> {
	// Hooks
	const live = useTransfersStore(useShallow((store) => rows.map((row) => store.stats[row.id])));

	// Memoized Constants
	return useMemo((): Record<number, TorrentStats> => {
		if (!isTauriRuntime()) return DEMO_STATS;
		const stats: Record<number, TorrentStats> = {};
		for (const item of live) if (item) stats[item.id] = item;
		return stats;
	}, [live]);
}

/**
 * The live numbers of one file that comes straight from a host. Its ids are its own: file 3 is not torrent 3.
 *
 * @example
 * ```ts
 * const stats = useDirectStats(transfer.id);
 * ```
 */
export function useDirectStats(id: number): DirectStats | undefined {
	return useTransfersStore((store) => store.directStats[id]);
}
