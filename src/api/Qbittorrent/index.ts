import { invoke } from "@tauri-apps/api/core";

/** `qb_detect`. `version` is omitted until qB writes one next to `BT_backup`. */
export type QbDetect = {
	found: boolean;
	path: string | null;
	version?: string;
};

export type QbState = "seeding" | "done" | "partial" | "missing";

/** One row from `qb_scan`. `progress` is 0–1 from files that already exist at `savePath`. */
export type QbItem = {
	infohash: string;
	name: string;
	savePath: string;
	sizeBytes: number;
	progress: number;
	state: QbState;
	category?: string;
	tags: Array<string>;
};

export type QbSkip = {
	infohash: string;
	reason: string;
};

export type QbImportResult = {
	imported: number;
	skipped: Array<QbSkip>;
};

/** `enten:qb-import`. `done` counts finished rows, including skips. */
export type QbImportEvent = {
	done: number;
	total: number;
	current?: string;
};

export function qbDetect(): Promise<QbDetect> {
	return invoke<QbDetect>("qb_detect");
}

export function qbScan(path?: string): Promise<Array<QbItem>> {
	return invoke<Array<QbItem>>("qb_scan", { path });
}

export function qbImport(args: { infohashes: Array<string>; keepSeeding: boolean; matchLibrary: boolean; path?: string }): Promise<QbImportResult> {
	return invoke<QbImportResult>("qb_import", args);
}
