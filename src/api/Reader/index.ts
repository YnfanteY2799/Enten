import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { Progress } from "@/api/Library/index.ts";

/** A program for comics this computer has. */
export type ReaderFound = { name: string; path: string };

export type ReaderMode = "paged" | "webtoon";
export type ReaderDirection = "rtl" | "ltr";

/** `null`: the size could not be read from its first bytes. */
export type ReaderPage = { width: number | null; height: number | null; broken: boolean };

/** What the user picked for a series. `null`: Enten finds it out, or the setting counts. */
export type ReaderLook = {
	mode: ReaderMode | null;
	direction: ReaderDirection | null;
	firstAlone: boolean | null;
	/** Whose copy is read when a chapter is here more than once (F126). */
	group: string | null;
	/** Percent of the height of the window, in a second (F125). */
	scrollSpeed: number | null;
	/** Until the page turns by itself (F125). */
	turnSeconds: number | null;
};

/** The same chapter from someone. */
export type ReaderCopy = { fileId: number; group: string | null; name: string };

/** What the reader opens: a file of the Library, or a book of a download that still arrives (F120). `exact`: this copy, whoever else's is usually read. */
export type ReaderTarget = { fileId: number; exact?: boolean } | { torrentId: number; index?: number | undefined };

/** What is read while it still arrives. */
export type ReaderArriving = {
	torrentId: number;
	/** Its place in the torrent. */
	index: number;
	/** `checking`: all of it is here, and the Safety Check looks at it. */
	stage: "arriving" | "paused" | "checking";
	/** 0 to 1. */
	fraction: number;
	/** What is here, from where to where, both 0 to 1. */
	parts: Array<[number, number]>;
	/** Bytes a second. */
	bps: number;
	peers: number;
};

/** What a download still needs before its first page. */
export type ReaderWaits = { waits: "start" | "check"; fraction: number; bps: number; peers: number };

/**
 * `enten:read`, only of a download: `waits` twice a second until it opens, `arriving` every second, `filed` when it is a file of the Library and
 * the same pages go on, and `failed` right before it closes for that reason.
 */
export type ReaderEvent =
	ReaderWaits | { session: string; arriving: ReaderArriving } | { session: string; filed: ReaderSession } | { session: string; failed: string };

/** The chapter or volume before or after this one that is here. `missing`: the ones between that are neither here nor read. */
export type ReaderNext = {
	/** `null`: it is in the same download, at `index`. */
	fileId: number | null;
	index: number | null;
	kind: "chapter" | "volume";
	number: number;
	to: number | null;
	title: string | null;
	missing: ReadonlyArray<number>;
};

/** A chapter or a volume that is open in Enten's reader. The picture of a page is at `address` followed by its number, from 0. */
export type ReaderSession = {
	session: string;
	address: string;
	/** `null`: it still arrives. */
	file: { id: number | null; name: string };
	series: { id: number; title: string; favorite: boolean } | null;
	unit: { id: number | null; kind: "chapter" | "volume"; number: number; to: number | null; title: string | null } | null;
	pages: ReadonlyArray<ReaderPage>;
	at: number;
	look: ReaderLook;
	found: { mode: ReaderMode; direction: ReaderDirection; from: "comicinfo" | "country" | "pages" | "setting" };
	previous: ReaderNext | null;
	next: ReaderNext | null;
	/** Empty when there is only this one. */
	copies: ReadonlyArray<ReaderCopy>;
	arriving: ReaderArriving | null;
};

export const readerDetectOptions = queryOptions({
	queryKey: ["reader", "found"] as const,
	queryFn: () => invoke<Array<ReaderFound>>("reader_detect"),
	staleTime: 60_000,
});

/** Opens a chapter or a volume in the user's manga program (`reader.external`). `name: null`: the one this computer uses for such files. */
export function readerOpen(fileId: number): Promise<{ name: string | null }> {
	return invoke("reader_open", { fileId });
}

/**
 * Opens it in Enten's own reader, and closes the one that was open. One that does not open leaves the other as it was. A download is waited for, and
 * `cancelled` when it was left before.
 */
export function readerStart(target: ReaderTarget): Promise<ReaderSession> {
	return invoke<ReaderSession>("reader_start", target);
}

/** The last page that is on the screen, from 0. */
export function readerAt(session: string, page: number): Promise<Progress | null> {
	return invoke<Progress | null>("reader_at", { session, page });
}

/** `null`: whatever is open, and what is still waited for. */
export function readerStop(session: string | null): Promise<null> {
	return invoke<null>("reader_stop", { session });
}

/** Only what is in `look` changes. `null` gives it back to Enten. */
export function readerSet(seriesId: number, look: Partial<ReaderLook>): Promise<ReaderLook> {
	return invoke<ReaderLook>("reader_set", { seriesId, ...look });
}
