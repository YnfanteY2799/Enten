import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/types/common.ts";

/** Engine lifecycle of a torrent (`TorrentState` in `src-tauri/src/engine/types.rs`). */
export type TorrentState = "metadata" | "queued" | "downloading" | "paused" | "seeding" | "scanning" | "completed" | "error";

export type MetaFile = {
	index: number;
	path: string;
	sizeBytes: number;
	selected: boolean;
};

/** Result of `torrent_inspect` (list-only; nothing is written). */
export type TorrentMetadata = {
	infohash: string;
	name: string;
	totalBytes: number;
	files: Array<MetaFile>;
	/** From a private tracker, which counts how much each user shares. A magnet never says so. */
	private: boolean;
};

export type TransferPriority = "high" | "normal" | "low";

/** How long one finished transfer keeps sharing. `default` follows the goal in Settings. */
export type SeedUntil = "default" | "ratio1" | "ratio2" | "hours48" | "never";

/** What can be set for one transfer (F82). */
export type TransferOptions = {
	/** Download limit in KiB/s, under the global one. `null` is no limit of its own. */
	limitKbps: number | null;
	priority: TransferPriority;
	seedUntil: SeedUntil;
	/** Share it once it is in the library. `null` follows `downloads.shareWhenDone`. */
	share: boolean | null;
};

/** Row of `torrent_list` (camelCase `Torrent`). */
export type Torrent = {
	id: number;
	infohash: string;
	name: string;
	state: TorrentState;
	savePath: string;
	queuePos: number | null;
	sizeBytes: number | null;
	doneBytes: number;
	/** Shared with others until now, in every session. Up to 30 s behind while it runs. */
	uploadedBytes: number;
	error: string | null;
	addedAt: number;
	completedAt: number | null;
	options: TransferOptions;
	/** What's next of its series, with more of that series behind it (F166). */
	boosted: boolean;
	files: Array<MetaFile>;
};

/** The pieces of one file. Neighbours can share a piece. */
export type PieceFile = {
	index: number;
	firstPiece: number;
	/** One past the last. */
	endPiece: number;
	/** Bytes from the start of the file with no gap: what a player could already read. */
	readyBytes: number;
};

/** Which parts are on disk. In a long torrent one cell stands for several pieces. */
export type PieceMap = {
	total: number;
	have: number;
	pieceBytes: number;
	piecesPerCell: number;
	/** How much of each cell is here, in percent. */
	cells: Array<number>;
	files: Array<PieceFile>;
};

/** A connected peer. The totals count from when it connected. */
export type PeerInfo = {
	address: string;
	client: string | null;
	downBytes: number;
	upBytes: number;
	/** It connected to us, not we to it. */
	incoming: boolean;
};

/** Result of `torrent_details`: what the detail sheet shows beyond the row and its stats. */
export type TorrentDetails = {
	magnet: string;
	/** Where its files can be opened. `null` until they passed the Safety Check. */
	folder: string | null;
	/** `null` while the torrent is not running, or its files are still being checked. */
	pieces: PieceMap | null;
	peers: Array<PeerInfo>;
	trackers: Array<string>;
	/** `null` when DHT is off, or the torrent is private and may not use it. */
	dhtNodes: number | null;
	private: boolean;
	/** Indexes of the files it brought already. While a finished download gets more of its files, these are not `selected`. */
	here: Array<number>;
	/** Indexes of the files the Safety Check keeps out. Picking one changes nothing. */
	refused: Array<number>;
};

/** One row of the 1 Hz `enten:torrent-stats` event. */
export type TorrentStats = {
	id: number;
	state: TorrentState;
	progressBytes: number;
	totalBytes: number;
	/** The total, not only of this session. */
	uploadedBytes: number;
	doneFraction: number;
	downloadBps: number;
	uploadBps: number;
	peers: number;
	seeds: number;
	etaSecs: number | null;
	fileProgress: Array<number>;
	/** The start of its video is here and is what its name says (F166). */
	watchable: boolean;
};

export type TorrentEventKind = "queued" | "state" | "completed" | "error" | "metadata";

export type TorrentEvent = {
	id: number;
	kind: TorrentEventKind;
	torrent: Torrent;
};

export function torrentList(mode?: Mode): Promise<Array<Torrent>> {
	return mode === undefined ? invoke<Array<Torrent>>("torrent_list") : invoke<Array<Torrent>>("torrent_list", { mode });
}

/** The lists of both modes. One mode's own key is on `torrentListOptions`. */
export const TORRENT_LISTS_KEY = ["torrent-list"] as const;

export function torrentListOptions(mode: Mode) {
	return queryOptions({ queryKey: [...TORRENT_LISTS_KEY, mode] as const, queryFn: () => torrentList(mode) });
}

/** `torrentUrl` is a source's `.torrent` link: the backend fetches it (code `torrent_url` when that fails). Used only without a magnet or a path. */
export function torrentInspect(args: { magnet?: string; torrentPath?: string; torrentUrl?: string }): Promise<TorrentMetadata> {
	return invoke<TorrentMetadata>("torrent_inspect", {
		magnet: args.magnet ?? null,
		torrentPath: args.torrentPath ?? null,
		torrentUrl: args.torrentUrl ?? null,
	});
}

/**
 * `sourceId`: the source whose search result this is, counted in its *Your downloads* once (the add does not depend on it).
 * `seriesId`: the series it was got for, so its files are filed there whatever their names say.
 */
export function torrentAdd(args: {
	magnet?: string;
	torrentPath?: string;
	torrentUrl?: string;
	fileIndexes?: Array<number>;
	sourceId?: string;
	seriesId?: number;
}): Promise<Torrent> {
	return invoke<Torrent>("torrent_add", {
		magnet: args.magnet ?? null,
		torrentPath: args.torrentPath ?? null,
		torrentUrl: args.torrentUrl ?? null,
		fileIndexes: args.fileIndexes ?? null,
		sourceId: args.sourceId ?? null,
		seriesId: args.seriesId ?? null,
	});
}

export function torrentPause(id: number): Promise<Torrent> {
	return invoke<Torrent>("torrent_pause", { id });
}

export function torrentResume(id: number): Promise<Torrent> {
	return invoke<Torrent>("torrent_resume", { id });
}

export function torrentRemove(id: number, deleteFiles: boolean): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("torrent_remove", { id, deleteFiles });
}

export function torrentReorder(ids: Array<number>): Promise<Array<Torrent>> {
	return invoke<Array<Torrent>>("torrent_reorder", { ids });
}

/**
 * Every file it should have. A finished download goes on with the new ones, and what it brought stays as it is. Without new ones a download that
 * was getting more is finished again.
 */
export function torrentSetFiles(id: number, selected: Array<number>): Promise<Torrent> {
	return invoke<Torrent>("torrent_set_files", { id, selected });
}

/** Starts a queued or paused torrent even when every slot is taken. */
export function torrentStartNow(id: number): Promise<Torrent> {
	return invoke<Torrent>("torrent_start_now", { id });
}

export function torrentSetOptions(id: number, options: TransferOptions): Promise<Torrent> {
	return invoke<Torrent>("torrent_set_options", { id, options });
}

export function torrentDetails(id: number): Promise<TorrentDetails> {
	return invoke<TorrentDetails>("torrent_details", { id });
}

/** `downloads_pause_all` / `downloads_resume_all` / `downloads_pause_all_status`. */
export type PauseAllStatus = { paused: boolean };

export function downloadsPauseAll(): Promise<PauseAllStatus> {
	return invoke<PauseAllStatus>("downloads_pause_all");
}

export function downloadsResumeAll(): Promise<PauseAllStatus> {
	return invoke<PauseAllStatus>("downloads_resume_all");
}

export function downloadsPauseAllStatus(): Promise<PauseAllStatus> {
	return invoke<PauseAllStatus>("downloads_pause_all_status");
}

/** `DiskStatus` in `src-tauri/src/engine/disk.rs`: the drive downloads land on, and the rows waiting for room on it. */
export type DiskStatus = {
	freeGb: number;
	totalGb: number;
	reserveGb: number;
	waiting: Array<number>;
	/** The same for two paths on one drive. Only good for comparing. */
	drive: string;
	/** The covers and wide pictures of the library that are kept on this computer. Only in the answer of `diskStatus`. */
	pictures?: { files: number; bytes: number };
};

export function diskStatus(): Promise<DiskStatus> {
	return invoke<DiskStatus>("disk_status");
}

/** The same for the drive that holds `path`. Fails with `folder_offline` when it is not there. */
export function driveStatus(path: string): Promise<DiskStatus> {
	return invoke<DiskStatus>("disk_status", { path });
}
