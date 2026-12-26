import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { SeriesCandidate } from "@/api/Search/index.ts";
import type { ParsedRelease } from "@/api/Parse/index.ts";
import type { Mode } from "@/types/common.ts";

export type ListStatus = "current" | "planning" | "completed" | "paused" | "dropped" | "repeating";
export type UnitKind = "episode" | "chapter" | "volume" | "special";

/** What Play opens: the unit in progress, else the first that is not done. */
export type NextUnit = {
	unitId: number;
	kind: UnitKind;
	number: number;
	title: string | null;
	/** `null`: it is not on this computer. */
	fileId: number | null;
	fraction: number;
	positionS: number | null;
	durationS: number | null;
};

/** A series of the library (`docs/reference/ipc.md`). Times are Unix milliseconds. */
export type LibraryItem = {
	seriesId: number;
	anilistId: number | null;
	mode: Mode;
	title: string;
	titleRomaji: string;
	titleNative: string | null;
	cover: string | null;
	coverColor: string | null;
	banner: string | null;
	format: string | null;
	year: number | null;
	genres: Array<string>;
	tags: Array<string>;
	/** AniList's status: `RELEASING`, `FINISHED`… */
	airing: string | null;
	status: ListStatus;
	/** 0–10. */
	score: number | null;
	/** Its place among the favorites. `null`: not one. */
	favorite: number | null;
	plan: { position: number; starred: boolean } | null;
	totalUnits: number | null;
	done: number;
	onDisk: number;
	/** On disk and not watched or read: the badge. */
	waiting: number;
	bytes: number;
	next: NextUnit | null;
	nextAiring: { at: number; unit: number } | null;
	lastAiredAt: number | null;
	lastActivityAt: number | null;
	addedAt: number;
};

export type LibraryFile = {
	id: number;
	path: string;
	name: string;
	bytes: number;
	missing: boolean;
	origin: "download" | "manual" | "import";
	resolution: string | null;
	group: string | null;
	unitTo: number | null;
};

/** A file whose series Enten is not sure of. A chapter made of images is one, named after its folder. */
export type UnsortedFile = { file: LibraryFile; parsed: ParsedRelease; candidates: Array<SeriesCandidate> };

/** `offline`: folders that could not be reached. Nothing in them was marked missing. */
export type ScanSummary = { added: number; missing: number; unsorted: number; offline: Array<Mode> };

/** Everything the library answers is under this key, by mode. `enten:library-changed` makes it stale. */
export const LIBRARY_KEY = "library";

export function libraryListOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "list"] as const,
		queryFn: () => invoke<Array<LibraryItem>>("library_list", { mode }),
	});
}

export function libraryUnsortedOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "unsorted"] as const,
		queryFn: () => invoke<Array<UnsortedFile>>("library_unsorted", { mode }),
	});
}

/** *Scan now*. It answers within about ten seconds; names AniList still has to answer arrive later, as `enten:library-changed`. */
export function libraryScan(mode: Mode): Promise<ScanSummary> {
	return invoke<ScanSummary>("library_scan", { mode });
}

/** *Pick series*, remembered for the names of these files. Also corrects files that have the wrong one. */
export function libraryMatch(mode: Mode, fileIds: ReadonlyArray<number>, anilistId: number): Promise<{ seriesId: number; linked: number; filed: number }> {
	return invoke("library_match", { mode, fileIds, anilistId });
}

/** What is left out stays as it is. `score: null` takes the score away. */
export type LibraryChange = { status?: ListStatus; score?: number | null };

export function librarySet(seriesId: number, change: LibraryChange): Promise<LibraryItem> {
	return invoke<LibraryItem>("library_set", { seriesId, ...change });
}

/** Progress and history stay. With `deleteFiles` its files go to the recycle bin and are not shared any more. */
export function libraryRemove(seriesId: number, deleteFiles: boolean): Promise<null> {
	return invoke<null>("library_remove", { seriesId, deleteFiles });
}

export function favoriteSet(mode: Mode, seriesId: number, on: boolean): Promise<null> {
	return invoke<null>("favorite_set", { mode, kind: "series", ref: seriesId, on });
}
