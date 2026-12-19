import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { TorrentMetadata } from "@/api/Torrents/index.ts";

export type SafetyLevel = "strict" | "balanced" | "off";

export type PreDecision = "allow" | "deselect" | "warn" | "block";

export type FileReport = {
	index: number;
	path: string;
	sizeBytes: number;
	decision: PreDecision;
	selected: boolean;
	reason: string | null;
	libraryReady: boolean;
};

export type SafetyReport = {
	policyVersion: number;
	infohash: string;
	mode: Mode;
	level: SafetyLevel;
	blocked: boolean;
	files: Array<FileReport>;
	warnings: Array<string>;
};

export type SafetyEvent = {
	id: number;
	infohash: string | null;
	torrentId: number | null;
	torrentFileId: number | null;
	filePath: string | null;
	stage: string;
	decision: string;
	reason: string | null;
	scanner: string | null;
	at: number;
};

export function safetyEvaluate(metadata: TorrentMetadata, mode: Mode): Promise<SafetyReport> {
	return invoke<SafetyReport>("safety_evaluate", { metadata, mode });
}

export function safetyScan(torrentId: number): Promise<SafetyReport> {
	return invoke<SafetyReport>("safety_scan", { torrentId });
}

export function safetyEvents(args?: { torrentId?: number; limit?: number }): Promise<Array<SafetyEvent>> {
	return invoke<Array<SafetyEvent>>("safety_events", {
		torrentId: args?.torrentId ?? null,
		limit: args?.limit ?? null,
	});
}
