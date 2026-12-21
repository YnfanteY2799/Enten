import { useHiddenKeys } from "@/stores/undoStore.ts";
import { DEMO_STATS, DEMO_TORRENTS, badgeFromReport, filterTorrents, isHeld, liveState, tabCounts, type DownloadsTab } from "./index.ts";
import { groupBySeries, isWaitingForSpace, mergeOrder, sortQueue, type QueueSection, type ReleaseName } from "./queueOrder.ts";
import { torrentList, type Torrent, type TorrentStats, type TransferOptions } from "@/api/Torrents/index.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTransfersStore } from "@/stores/transfersStore.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import useTauriEvent from "@/utils/hooks/useTauriEvent.ts";
import useReleaseNames from "./useReleaseNames.ts";
import { useMemo, useState } from "react";

import type { SafetyReport } from "@/api/Safety/index.ts";
import type { Mode, SafetyBadge } from "@/types/common.ts";

export type DownloadsQueue = {
	torrents: Array<Torrent>;
	/** The rows of the open tab as they are drawn: one section, or one per series. */
	sections: Array<QueueSection>;
	/** The same rows top to bottom. */
	items: Array<Torrent>;
	/** Series and episode by raw torrent name. */
	names: Record<string, ReleaseName>;
	/** How many torrents start before a queued one, by id. One that waits for disk space is not in the line. */
	ahead: Record<number, number>;
	/** False until the first list arrives, so an empty list is known to be empty. */
	ready: boolean;
	loadFailed: boolean;
	stats: Record<number, TorrentStats>;
	counts: Record<DownloadsTab, number>;
	/** Safety reports seen since the page opened, by infohash. */
	reports: Record<string, SafetyReport>;
	badges: Record<number, SafetyBadge>;
	knownHashes: Array<string>;
	/** Shows some queued rows in a new order. Returns the whole line, front first, for `torrentReorder`. */
	placeInLine: (movedIds: ReadonlyArray<number>) => Array<number>;
	/** The same, with one torrent moved to the front or the back. */
	placeAtEnd: (id: number, end: "front" | "back") => Array<number>;
	/** Shows new options before the engine has applied them. */
	showOptions: (id: number, options: TransferOptions) => void;
	refresh: () => void;
	applyReport: (report: SafetyReport) => void;
};

type UseDownloadsQueueOptions = {
	mode: Mode;
	tab: DownloadsTab;
	/** Split the rows by series. The queued tab ignores it: there the order is the point. */
	grouped: boolean;
};

/**
 * The torrents of one mode with their live stats, Safety badges and totals.
 *
 * Trap: stats come from `transfersStore` (1 Hz); the list is a query that engine events refresh.
 *
 * @example
 * ```ts
 * const queue = useDownloadsQueue({ mode, tab, grouped: true });
 * ```
 */
export default function useDownloadsQueue({ mode, tab, grouped }: UseDownloadsQueueOptions): DownloadsQueue {
	// State
	const [reports, setReports] = useState<Record<string, SafetyReport>>({});

	// Hooks
	const queryClient = useQueryClient();
	const storeStats = useTransfersStore((s) => s.stats);
	const hidden = useHiddenKeys();
	const listQuery = useQuery({
		queryKey: ["torrent-list", mode],
		queryFn: async (): Promise<Array<Torrent>> => (!isTauriRuntime() ? DEMO_TORRENTS : torrentList(mode)),
	});

	// Constants
	const stats = isTauriRuntime() ? storeStats : DEMO_STATS;

	// Memoized Constants
	// Removed ones wait for their undo toast to run out out of sight.
	const torrents = useMemo(
		(): Array<Torrent> => (listQuery.data ?? (isTauriRuntime() ? [] : DEMO_TORRENTS)).filter((row) => !hidden.has(`torrent-${row.id}`)),
		[listQuery.data, hidden],
	);
	const knownHashes = useMemo(() => torrents.map((row) => row.infohash), [torrents]);
	const rawNames = useMemo(() => torrents.map((row) => row.name), [torrents]);
	const names = useReleaseNames(rawNames, mode);
	const sorted = useMemo(() => sortQueue(torrents, (row) => liveState(row, stats[row.id])), [torrents, stats]);
	const line = useMemo(() => filterTorrents(sorted, stats, "queued"), [sorted, stats]);
	const ahead = useMemo(() => Object.fromEntries(line.filter((row) => !isWaitingForSpace(row)).map((row, place) => [row.id, place])), [line]);
	const sections = useMemo((): Array<QueueSection> => {
		const rows = filterTorrents(sorted, stats, tab);
		return grouped && tab !== "queued" ? groupBySeries(rows, names) : [{ key: "all", series: null, rows }];
	}, [sorted, stats, tab, grouped, names]);
	const items = useMemo(() => sections.flatMap((section) => section.rows), [sections]);
	const counts = useMemo(() => tabCounts(torrents, (row) => liveState(row, stats[row.id])), [torrents, stats]);
	const badges = useMemo((): Record<number, SafetyBadge> => {
		const out: Record<number, SafetyBadge> = {};
		for (const torrent of torrents) {
			const held = isHeld(torrent, liveState(torrent, stats[torrent.id]));
			out[torrent.id] = held ? "blocked" : badgeFromReport(reports[torrent.infohash]);
		}
		return out;
	}, [torrents, stats, reports]);

	useTauriEvent("enten:torrent-event", refresh);
	useTauriEvent<SafetyReport>("enten:safety-status", applyReport);

	// Functions
	function refresh(): void {
		void queryClient.invalidateQueries({ queryKey: ["torrent-list", mode] });
	}

	function applyReport(report: SafetyReport): void {
		setReports((prev) => ({ ...prev, [report.infohash]: report }));
	}

	function showLine(ids: Array<number>): Array<number> {
		const placeOf = new Map(ids.map((id, place) => [id, place]));
		queryClient.setQueryData<Array<Torrent>>(["torrent-list", mode], (rows) => rows?.map((row) => ({ ...row, queuePos: placeOf.get(row.id) ?? row.queuePos })));
		return ids;
	}

	function placeInLine(movedIds: ReadonlyArray<number>): Array<number> {
		const ids = line.map((row) => row.id);
		return showLine(mergeOrder(ids, movedIds));
	}

	function placeAtEnd(id: number, end: "front" | "back"): Array<number> {
		const others = line.map((row) => row.id).filter((other) => other !== id);
		return showLine(end === "front" ? [id, ...others] : [...others, id]);
	}

	function showOptions(id: number, options: TransferOptions): void {
		queryClient.setQueryData<Array<Torrent>>(["torrent-list", mode], (rows) => rows?.map((row) => (row.id === id ? { ...row, options } : row)));
	}

	return {
		torrents,
		sections,
		items,
		names,
		ahead,
		stats,
		counts,
		reports,
		badges,
		knownHashes,
		ready: !listQuery.isPending,
		loadFailed: listQuery.isError,
		placeInLine,
		placeAtEnd,
		showOptions,
		refresh,
		applyReport,
	};
}
