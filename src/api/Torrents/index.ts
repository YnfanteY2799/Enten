import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

/** Engine lifecycle of a torrent (`TorrentState` in `src-tauri/src/engine/types.rs`). */
export type TorrentState = "metadata" | "queued" | "downloading" | "paused" | "seeding" | "scanning" | "completed" | "error";

/** Row of `torrent_list` (camelCase `Torrent`). */
export type Torrent = {
	id: number;
	name: string;
	state: TorrentState;
	sizeBytes: number | null;
	doneBytes: number;
};

export function torrentList(mode?: Mode): Promise<Array<Torrent>> {
	return mode === undefined ? invoke<Array<Torrent>>("torrent_list") : invoke<Array<Torrent>>("torrent_list", { mode });
}
