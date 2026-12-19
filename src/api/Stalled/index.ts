import { invoke } from "@tauri-apps/api/core";

import type { SafetyReport } from "@/api/Safety/index.ts";
import type { SearchHit } from "@/api/Search/index.ts";
import type { Torrent } from "@/api/Torrents/index.ts";

/** Search hit that already passed Safety. `seeders` here belong to the candidate, not the stalled download. */
export type StalledCandidate = SearchHit & { safety: SafetyReport };

/** In-memory F95 offer. `seeders` is the stalled torrent and stays 0. */
export type StalledOffer = {
	torrentId: number;
	since: number;
	seeders: number;
	candidate: StalledCandidate | null;
};

export function stalledList(): Promise<Array<StalledOffer>> {
	return invoke<Array<StalledOffer>>("stalled_list");
}

export function stalledKeep(torrentId: number): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("stalled_keep", { torrentId });
}

export function stalledSwap(torrentId: number): Promise<Torrent> {
	return invoke<Torrent>("stalled_swap", { torrentId });
}
