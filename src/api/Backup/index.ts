import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

export type BackupCounts = { series: number; rules: number; sources: number; history: number };

export type BackupSummary = { format: number; app: string; schema: number; createdAt: number; device: string; counts: BackupCounts };

export type BackupImportResult = { summary: BackupSummary; applied: boolean };

/** One that Enten made by itself: because it was time, or before an update or a restore. */
export type Backup = {
	path: string;
	why: "time" | "update" | "restore";
	createdAt: number;
	bytes: number;
	app: string;
	/** The computer it was made on. Several can share a folder. */
	device: string;
	counts: BackupCounts;
};

/** `away`: the picked folder (`detail`) is not there, and they are made in Enten's own. `failed`: there was none, and why. */
export type BackupTrouble = { kind: "away" | "failed"; detail: string | null };

const BACKUPS_KEY = "backups";

/** The ones Enten made by itself, the newest first. `folder`: the one that was picked for them. */
export function backupsOptions(folder: string | null) {
	return queryOptions({ queryKey: [BACKUPS_KEY, "list", folder] as const, queryFn: () => invoke<Array<Backup>>("backup_list", { folder }) });
}

/** What was wrong with them the last time Enten looked. */
export function backupTroubleOptions() {
	return queryOptions({ queryKey: [BACKUPS_KEY, "trouble"] as const, queryFn: () => invoke<BackupTrouble | null>("backup_trouble") });
}

/** After one was made: the list, and what was wrong. */
export const BACKUPS = [BACKUPS_KEY] as const;

/** One more, now, in `folder` or in Enten's own. */
export function backupNow(folder: string | null): Promise<{ path: string; bytes: number }> {
	return invoke("backup_now", { folder });
}

/** Without `confirm` it only says what is in it. With it, it takes its place when Enten opens again. */
export function backupImport(path: string, confirm = true): Promise<BackupImportResult> {
	return invoke<BackupImportResult>("backup_import", { path, confirm });
}

/** `path`: a file, or a folder to put it in. */
export function backupExport(path: string): Promise<{ path: string; bytes: number }> {
	return invoke("backup_export", { path });
}

/** Closes Enten and opens it again. */
export function appRestart(): Promise<null> {
	return invoke<null>("app_restart");
}
