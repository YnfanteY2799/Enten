import { directList, type DirectStats, type DirectTransfer } from "@/api/Direct/index.ts";
import { torrentList, type Torrent, type TorrentEvent, type TorrentStats } from "@/api/Torrents/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";

import type { QueuedTransfer, Transfer } from "@/types/common.ts";

/** Row of the 1 Hz `enten:torrent-stats` event (`TorrentStats`). */
export type EngineStats = TorrentStats;

/** The speed of everything together, once per stats event. */
export type ThroughputSample = { at: number; downloadBps: number; uploadBps: number; peers: number };

type TransfersState = {
	torrents: Array<Torrent>;
	stats: Record<number, EngineStats>;
	/** Files that come straight from a host. Their ids are their own: file 3 is not torrent 3. */
	direct: Array<DirectTransfer>;
	directStats: Record<number, DirectStats>;
	/** The last minute and a bit of totals, oldest first. Kept here so a page that opens late still has its past. */
	throughput: ReadonlyArray<ThroughputSample>;
};

export const useTransfersStore = create<TransfersState>(() => ({ torrents: [], stats: {}, direct: [], directStats: {}, throughput: [] }));

/** A minute on the chart, plus slack for what slides off its left edge. */
const THROUGHPUT_KEEP_MS = 66_000;

/** Torrents report once a second. After this long without a word, none is running. */
const TORRENTS_QUIET_MS = 1_500;

/**
 * Adds one event's totals to the history and drops what is too old to show.
 *
 * Why from the event and not from `stats`: a row can leave that map between two events, when it stops.
 */
function pushThroughput(history: ReadonlyArray<ThroughputSample>, items: ReadonlyArray<EngineStats>, directBps: number): Array<ThroughputSample> {
	const at = Date.now();
	const total: ThroughputSample = { at, downloadBps: directBps, uploadBps: 0, peers: 0 };
	for (const item of items) {
		if (item.state === "downloading") total.downloadBps += item.downloadBps;
		if (item.state === "downloading" || item.state === "seeding") total.uploadBps += item.uploadBps;
		total.peers += item.peers;
	}
	return [...history.filter((sample) => at - sample.at < THROUGHPUT_KEEP_MS), total];
}

function sameValue(a: unknown, b: unknown): boolean {
	if (!Array.isArray(a) || !Array.isArray(b)) return a === b;
	return a.length === b.length && a.every((value, at) => value === b[at]);
}

/**
 * The rows of one report by id. A row that says what it said last time stays the same object, so whatever reads that one row is
 * not drawn again for the others.
 */
function sameRow<T extends object>(a: T, b: T): boolean {
	const keys = Object.keys(b) as Array<keyof T>;
	return keys.length === Object.keys(a).length && keys.every((key) => sameValue(a[key], b[key]));
}

/**
 * The rows of one report by id. A row that says what it said last time stays the same object, so whatever reads that one row is
 * not drawn again for the others.
 */
function keepSame<T extends { id: number }>(before: Record<number, T>, items: ReadonlyArray<T>): Record<number, T> {
	const rows: Record<number, T> = {};
	for (const item of items) {
		const last = before[item.id];
		rows[item.id] = last !== undefined && sameRow(last, item) ? last : item;
	}
	return rows;
}

/**
 * A list made from the store that stays the same array while it says the same, and keeps the same object for each row that does.
 * A component that selects with it is drawn again only when what it shows changed.
 */
function steady<T extends object>(read: (state: TransfersState) => Array<T>): (state: TransfersState) => Array<T> {
	let from: TransfersState | null = null;
	let last: Array<T> = [];
	return (state: TransfersState): Array<T> => {
		if (state === from) return last;
		from = state;
		const next = read(state).map((row, at) => {
			const before = last[at];
			return before !== undefined && sameRow(before, row) ? before : row;
		});
		if (next.length !== last.length || next.some((row, at) => row !== last[at])) last = next;
		return last;
	};
}

function speedOf(stats: Record<number, DirectStats>): number {
	return Object.values(stats).reduce((sum, item) => sum + item.downloadBps, 0);
}

/**
 * Engine rows as the sidebar's `Transfer` list. Only queued, downloading and paused ones are kept:
 * seeding, scanning, completed and failed ones are not transfers in flight.
 */
export function toTransfers(torrents: ReadonlyArray<Torrent>, stats: Record<number, EngineStats>): Array<Transfer> {
	const out: Array<Transfer> = [];
	for (const torrent of torrents) {
		const live = stats[torrent.id];
		const state = live?.state ?? torrent.state;
		if (state !== "downloading" && state !== "queued" && state !== "paused" && state !== "metadata") continue;
		const total = live?.totalBytes ?? torrent.sizeBytes;
		const done = live?.progressBytes ?? torrent.doneBytes;
		const pct = live ? live.doneFraction * 100 : total ? (done / total) * 100 : 0;
		out.push({
			id: String(torrent.id),
			title: torrent.name,
			doneBytes: done,
			totalBytes: total,
			pct: Math.round(Math.min(100, Math.max(0, pct))),
			bps: state === "downloading" && live ? live.downloadBps : 0,
			etaSecs: state === "downloading" && live ? live.etaSecs : null,
			state: state === "downloading" ? "downloading" : state === "paused" ? "paused" : "queued",
		});
	}
	return out;
}

/** The same for files that come straight from a host. */
export function directTransfers(direct: ReadonlyArray<DirectTransfer>, stats: Record<number, DirectStats>): Array<Transfer> {
	const out: Array<Transfer> = [];
	for (const { id, name, state, sizeBytes, doneBytes } of direct) {
		if (state !== "downloading" && state !== "queued" && state !== "paused") continue;
		const live = stats[id];
		const total = live?.totalBytes ?? sizeBytes;
		const done = live?.doneBytes ?? doneBytes;
		out.push({
			state,
			title: name,
			// Torrents count from 1 too.
			id: `direct-${id}`,
			pct: total ? Math.round(Math.min(1, done / total) * 100) : 0,
			bps: state === "downloading" && live ? live.downloadBps : 0,
			etaSecs: state === "downloading" && live ? live.etaSecs : null,
			doneBytes: done,
			totalBytes: total,
		});
	}
	return out;
}

/** True while something is downloading or waiting to: the sidebar card's visibility rule. */
export function hasActiveTransfers(transfers: ReadonlyArray<Pick<Transfer, "state">>): boolean {
	return transfers.some((transfer) => transfer.state === "downloading" || transfer.state === "queued");
}

/**
 * Everything in flight, torrents then files, with its live numbers. A selector: `useTransfersStore(selectTransfers)`.
 * The same array while nothing in it moved, such as when all that runs is being shared.
 */
export const selectTransfers = steady(
	(state): Array<Transfer> => [...toTransfers(state.torrents, state.stats), ...directTransfers(state.direct, state.directStats)],
);

/** The same without the numbers. It changes when a transfer comes, goes or changes state, not with every percent. */
export const selectQueue = steady((state): Array<QueuedTransfer> => selectTransfers(state).map(({ id, title, state: doing }) => ({ id, title, state: doing })));

// Browser preview and tests have no engine: let them drive the store by hand (`__entenTransfers.setState(...)`).
if (typeof window !== "undefined" && import.meta.env.DEV)
	(window as unknown as { __entenTransfers: typeof useTransfersStore }).__entenTransfers = useTransfersStore;

/**
 * Reads a list again each time it is called and hands on the answer, unless one asked for later is already in: answers can cross.
 * A failed read changes nothing.
 */
function readInOrder<T>(read: () => Promise<T>, accept: (value: T) => void): () => Promise<void> {
	let asked = 0;
	let accepted = 0;
	return async (): Promise<void> => {
		asked += 1;
		const turn = asked;
		try {
			const value = await read();
			if (turn < accepted) return;
			accepted = turn;
			accept(value);
		} catch {
			/* engine not ready: keep the last list */
		}
	};
}

let started = false;

/**
 * Follow the engine: the list once, again on every `enten:torrent-event` (added, removed, state change), and the live
 * progress from `enten:torrent-stats`. Outside Tauri (browser preview) there is no engine, so the list stays empty.
 */
export function startTransfersSync(): void {
	if (started || !isTauriRuntime()) return;
	started = true;
	/** When the torrents last reported. */
	let torrentsAt = 0;

	const refresh = readInOrder(torrentList, (torrents) => useTransfersStore.setState({ torrents }));
	const refreshDirect = readInOrder(directList, ({ transfers }) => useTransfersStore.setState({ direct: transfers }));

	void listen<TorrentEvent>("enten:torrent-event", ({ payload: { id, torrent } }) => {
		// Its last stats still say "downloading". The row itself knows better now.
		if (torrent.state !== "downloading" && torrent.state !== "seeding") useTransfersStore.setState(({ stats: { [id]: _stopped, ...stats } }) => ({ stats }));
		void refresh();
	});
	void listen("enten:direct-event", () => void refreshDirect());
	void listen<{ locked: boolean }>("enten:lock-changed", (event) => {
		if (!event.payload.locked) {
			// Stats were frozen while locked; drop them so stale speeds do not linger until the next tick.
			useTransfersStore.setState({ stats: {}, directStats: {} });
			void refresh();
			void refreshDirect();
		}
	});
	void listen<{ items: Array<EngineStats> }>("enten:torrent-stats", (event) => {
		// The engine reports everything that runs, every time. What is missing has stopped.
		torrentsAt = Date.now();
		useTransfersStore.setState((state) => ({
			stats: keepSame(state.stats, event.payload.items),
			throughput: pushThroughput(state.throughput, event.payload.items, speedOf(state.directStats)),
		}));
	});
	void listen<{ items: Array<DirectStats> }>("enten:direct-stats", ({ payload: { items } }) => {
		// One sample a second is enough. While torrents run, their event adds it, with these speeds in it.
		const alone = Date.now() - torrentsAt > TORRENTS_QUIET_MS;
		useTransfersStore.setState((state) => {
			const directStats = keepSame(state.directStats, items);
			return alone ? { directStats, throughput: pushThroughput(state.throughput, [], speedOf(directStats)) } : { directStats };
		});
	});
	void refresh();
	void refreshDirect();
}
