import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { Progress } from "@/api/Library/index.ts";

/** A program for comics this computer has. */
export type ReaderFound = { name: string; path: string };

export type ReaderMode = "paged" | "webtoon";
export type ReaderDirection = "rtl" | "ltr";

/** `null`: the size could not be read from its first bytes. */
export type ReaderPage = { width: number | null; height: number | null; broken: boolean };

/** What the user picked for a series. `null`: Enten finds it out. */
export type ReaderLook = { mode: ReaderMode | null; direction: ReaderDirection | null; firstAlone: boolean | null };

/** The chapter or volume before or after this one that is here. `missing`: the ones between that are neither here nor read. */
export type ReaderNext = {
	fileId: number;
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
	file: { id: number; name: string };
	series: { id: number; title: string; favorite: boolean } | null;
	unit: { id: number; kind: "chapter" | "volume"; number: number; to: number | null; title: string | null } | null;
	pages: ReadonlyArray<ReaderPage>;
	at: number;
	look: ReaderLook;
	found: { mode: ReaderMode; direction: ReaderDirection; from: "comicinfo" | "country" | "pages" | "setting" };
	previous: ReaderNext | null;
	next: ReaderNext | null;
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

/** Opens it in Enten's own reader, and closes the one that was open. One that does not open leaves the other as it was. */
export function readerStart(fileId: number): Promise<ReaderSession> {
	return invoke<ReaderSession>("reader_start", { fileId });
}

/** The last page that is on the screen, from 0. */
export function readerAt(session: string, page: number): Promise<Progress | null> {
	return invoke<Progress | null>("reader_at", { session, page });
}

export function readerStop(session: string): Promise<null> {
	return invoke<null>("reader_stop", { session });
}

/** Only what is in `look` changes. `null` gives it back to Enten. */
export function readerSet(seriesId: number, look: Partial<ReaderLook>): Promise<ReaderLook> {
	return invoke<ReaderLook>("reader_set", { seriesId, ...look });
}
