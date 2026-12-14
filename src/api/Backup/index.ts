import { invoke } from "@tauri-apps/api/core";

export type BackupImportResult = Record<string, unknown>;

export function backupImport(path: string, confirm = true): Promise<BackupImportResult> {
	return invoke<BackupImportResult>("backup_import", { path, confirm });
}
