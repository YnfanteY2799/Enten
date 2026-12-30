import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

export type BackupCounts = { series: number; rules: number; sources: number; history: number };

export type BackupSummary = { format: number; app: string; schema: number; createdAt: number; device: string; counts: BackupCounts };

export type BackupImportResult = { summary: BackupSummary; applied: boolean };

/** One that Enten made by itself: because it was time, or before an update or a restore. */
export type Backup = { path: string; why: "time" | "update" | "restore"; createdAt: number; bytes: number; app: string; counts: BackupCounts };

/** The ones Enten made by itself, the newest first. */
export function backupsOptions() {
	return queryOptions({ queryKey: ["backups"] as const, queryFn: () => invoke<Array<Backup>>("backup_list") });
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
