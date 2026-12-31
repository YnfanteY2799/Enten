import { queryOptions } from "@tanstack/react-query";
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
	/** It failed before, or the user called it bad (F121). `reason` is a code, or `user`. */
	heldBefore?: { reason: string; at: number };
};

/** What was remembered as bad: a whole download, or one file when it has a size. */
export type KnownBad = { id: number; at: number; name: string; reason: string; sizeBytes: number | null };

/** What *This file is bad* is about. */
export type BadThing = { torrentId: number } | { directId: number } | { fileId: number };

export const KNOWN_BAD_KEY = ["safety-known"] as const;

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

/** *Check again*. A file straight from a host is checked in the background, and answers `null`. */
export function safetyScan(download: { torrentId: number } | { directId: number }): Promise<SafetyReport | null> {
	return invoke<SafetyReport | null>("safety_scan", download);
}

export function safetyKnownRemove(ids: ReadonlyArray<number>): Promise<void> {
	return invoke("safety_known_remove", { ids });
}

/** To the recycle bin, and held back from now on. */
export function safetyMarkBad(thing: BadThing): Promise<void> {
	return invoke("safety_mark_bad", thing);
}

export const knownBadOptions = queryOptions({
	queryKey: KNOWN_BAD_KEY,
	queryFn: () => invoke<Array<KnownBad>>("safety_known_list"),
});

/** The antivirus that would be asked on this computer. */
export const safetyScannerOptions = queryOptions({
	queryKey: ["safety-scanner"],
	queryFn: () => invoke<{ name: string | null }>("safety_scanner"),
});

/** What the check wrote down about one torrent. `state`: ask again when that changes. */
export const safetyEventsOptions = (torrentId: number, state: string) =>
	queryOptions({
		queryKey: ["safety-events", torrentId, state],
		queryFn: () => safetyEvents({ torrentId, limit: 500 }),
	});

export function safetyEvents(args?: { torrentId?: number; limit?: number }): Promise<Array<SafetyEvent>> {
	return invoke<Array<SafetyEvent>>("safety_events", { torrentId: args?.torrentId ?? null, limit: args?.limit ?? null });
}

/** Where to point the file manager for the quarantine folder: its first entry, or the folder while it is empty. */
export function quarantineFolder(): Promise<string> {
	return invoke<string>("quarantine_folder");
}
