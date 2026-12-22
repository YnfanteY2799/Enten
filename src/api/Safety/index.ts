import { invoke } from "@tauri-apps/api/core";

import type { TorrentMetadata } from "@/api/Torrents/index.ts";
import type { Mode } from "@/types/common.ts";

export type SafetyLevel = "strict" | "balanced" | "off";

export type PreDecision = "allow" | "deselect" | "warn" | "block";

export type FileReport = {
	path: string;
	index: number;
	sizeBytes: number;
	selected: boolean;
	decision: PreDecision;
	reason: string | null;
	libraryReady: boolean;
};

export type SafetyReport = {
	mode: Mode;
	infohash: string;
	blocked: boolean;
	level: SafetyLevel;
	policyVersion: number;
	warnings: Array<string>;
	files: Array<FileReport>;
};

export type SafetyEvent = {
	id: number;
	at: number;
	stage: string;
	decision: string;
	reason: string | null;
	scanner: string | null;
	filePath: string | null;
	infohash: string | null;
	torrentId: number | null;
	torrentFileId: number | null;
};

export function safetyEvaluate(metadata: TorrentMetadata, mode: Mode): Promise<SafetyReport> {
	return invoke<SafetyReport>("safety_evaluate", { metadata, mode });
}

export function safetyScan(torrentId: number): Promise<SafetyReport> {
	return invoke<SafetyReport>("safety_scan", { torrentId });
}

export function safetyEvents(args?: { torrentId?: number; limit?: number }): Promise<Array<SafetyEvent>> {
	return invoke<Array<SafetyEvent>>("safety_events", { torrentId: args?.torrentId ?? null, limit: args?.limit ?? null });
}

/** Where to point the file manager for the quarantine folder: its first entry, or the folder while it is empty. */
export function quarantineFolder(): Promise<string> {
	return invoke<string>("quarantine_folder");
}
