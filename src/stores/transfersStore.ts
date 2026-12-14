import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";

import type { Transfer } from "@/components/ui/sidebar/utils/utils.ts";

/** Engine lifecycle of a torrent (`TorrentState` in `src-tauri/src/engine/types.rs`). */
type EngineState = "metadata" | "queued" | "downloading" | "paused" | "seeding" | "scanning" | "completed" | "error";

/** Row of `torrent_list` (camelCase `Torrent`). */
type EngineTorrent = { id: number; name: string; state: EngineState; sizeBytes: number | null; doneBytes: number };

/** Row of the 1 Hz `enten:torrent-stats` event (`TorrentStats`). */
type EngineStats = { id: number; state: EngineState; progressBytes: number; totalBytes: number; doneFraction: number; downloadBps: number };

type TransfersState = {
	torrents: Array<EngineTorrent>;
	stats: Record<number, EngineStats>;
};

const BYTES_PER_MB = 1024 * 1024;

export const useTransfersStore = create<TransfersState>(() => ({ torrents: [], stats: {} }));

function sizeLabel(done: number, total: number | null): string {
	if (total === null || total <= 0) return "Resolving";
	return `${(done / BYTES_PER_MB).toFixed(0)} MB of ${(total / BYTES_PER_MB).toFixed(0)} MB`;
}

/**
 * Engine rows as the sidebar's `Transfer` list. Only queued, downloading and paused torrents are kept:
 * metadata, seeding, scanning, completed and failed ones are not transfers in flight.
 */
export function toTransfers(torrents: ReadonlyArray<EngineTorrent>, stats: Record<number, EngineStats>): Array<Transfer> {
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
			label: state === "queued" ? "Queued" : sizeLabel(done, total),
			pct: Math.round(Math.min(100, Math.max(0, pct))),
			speed: state === "downloading" && live ? live.downloadBps / BYTES_PER_MB : 0,
			state: state === "downloading" ? "downloading" : state === "paused" ? "paused" : "queued",
		});
	}
	return out;
}

/** True while something is downloading or waiting to: the sidebar card's visibility rule. */
export function hasActiveTransfers(transfers: ReadonlyArray<Transfer>): boolean {
	return transfers.some((transfer) => transfer.state === "downloading" || transfer.state === "queued");
}

// Browser preview and tests have no engine: let them drive the store by hand (`__entenTransfers.setState(...)`).
if (typeof window !== "undefined" && import.meta.env.DEV)
	(window as unknown as { __entenTransfers: typeof useTransfersStore }).__entenTransfers = useTransfersStore;

let started = false;

/**
 * Follow the engine: the list once, again on every `enten:torrent-event` (added, removed, state change), and the live
 * progress from `enten:torrent-stats`. Outside Tauri (browser preview) there is no engine, so the list stays empty.
 */
export function startTransfersSync(): void {
	if (started || !isTauriRuntime()) return;
	started = true;

	async function refresh(): Promise<void> {
		try {
			useTransfersStore.setState({ torrents: await invoke<Array<EngineTorrent>>("torrent_list") });
		} catch {
			/* engine not ready: keep the last list */
		}
	}

	void listen("enten:torrent-event", () => void refresh());
	void listen<{ items: Array<EngineStats> }>("enten:torrent-stats", (event) => {
		const stats = { ...useTransfersStore.getState().stats };
		for (const item of event.payload.items) stats[item.id] = item;
		useTransfersStore.setState({ stats });
	});
	void refresh();
}
