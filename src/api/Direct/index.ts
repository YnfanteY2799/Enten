import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { TorrentMetadata, TorrentState } from "@/api/Torrents/index.ts";
import type { Mode } from "@/types/common.ts";

/** Why nothing direct may run right now (`Hold` in `src-tauri/src/engine/direct/types.rs`). */
export type DirectHold = "pauseAll" | "vpn" | "power" | "gaming" | "away";

/** One file that comes straight from a host (camelCase `DirectTransfer`). */
export type DirectTransfer = {
	id: number;
	url: string;
	host: string;
	/** The file name, as the host gave it. */
	name: string;
	/** Never `metadata` or `seeding`. */
	state: TorrentState;
	queuePos: number | null;
	/** `null` when the host does not say. */
	sizeBytes: number | null;
	doneBytes: number;
	/** False starts over after a pause: the host only sends whole files. */
	resumable: boolean;
	error: string | null;
	addedAt: number;
	completedAt: number | null;
	/** What's next of its series, with more of that series behind it (F166). */
	boosted: boolean;
	/** Where the file can be opened. `null` until it passed the Safety Check. */
	folder: string | null;
};

/** Result of `direct_list`. */
export type DirectList = { hold: DirectHold | null; transfers: Array<DirectTransfer> };

/** One row of the 1 Hz `enten:direct-stats` event. Only what is downloading. */
export type DirectStats = { id: number; doneBytes: number; totalBytes: number | null; downloadBps: number; etaSecs: number | null };

export function directList(mode?: Mode): Promise<DirectList> {
	return invoke<DirectList>("direct_list", { mode: mode ?? null });
}

/** The lists of both modes. One mode's own key is on `directListOptions`. */
export const DIRECT_LISTS_KEY = ["direct-list"] as const;

export function directListOptions(mode: Mode) {
	return queryOptions({ queryKey: [...DIRECT_LISTS_KEY, mode] as const, queryFn: () => directList(mode) });
}

/** What is behind a link, for `safetyEvaluate`. Nothing is added. */
export function directInspect(url: string, mode: Mode): Promise<TorrentMetadata> {
	return invoke<TorrentMetadata>("direct_inspect", { mode, url });
}

/** `seriesId`: the series it was got for, so its file is filed there whatever its name says. */
export function directAdd(url: string, mode: Mode, seriesId?: number): Promise<DirectTransfer> {
	return invoke<DirectTransfer>("direct_add", { mode, url, seriesId: seriesId ?? null });
}

export function directPause(id: number): Promise<DirectTransfer> {
	return invoke<DirectTransfer>("direct_pause", { id });
}

export function directResume(id: number): Promise<DirectTransfer> {
	return invoke<DirectTransfer>("direct_resume", { id });
}

/** First in line. It starts as soon as its host has room. */
export function directMoveFirst(id: number): Promise<DirectTransfer> {
	return invoke<DirectTransfer>("direct_move_first", { id });
}

export function directRemove(id: number, deleteFile: boolean): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("direct_remove", { id, deleteFile });
}
