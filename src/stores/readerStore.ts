import { create } from "zustand";

import type { ReaderSession } from "@/api/Reader/index.ts";

/** A chapter or a volume that someone wants to read, with what the messages call it. `exact`: this copy, and not the one of whom the series is read. */
export type ReadTarget = { fileId: number; name: string; exact?: boolean };

type ReaderState = {
	/** Asks which program opens manga. `target`: what waits for the answer, `null` from Settings. `lost`: the one that was picked is gone. */
	picking: { target: ReadTarget | null; lost: boolean } | null;
	/** Open in Rust, and waiting for its page. */
	ready: ReaderSession | null;
	/** Writes how far the one that is open is. The next one waits for it. */
	settle: (() => Promise<void>) | null;
	/** The reader has the whole window. */
	fullscreen: boolean;
	/** The sidebar was opened by hand while reading. It is closed there, whatever the setting says, and the setting stays as it is. */
	sidebar: boolean;
};

export const useReaderStore = create<ReaderState>(() => ({ picking: null, ready: null, settle: null, fullscreen: false, sidebar: false }));

/** Where a strip was, by file or by download: the page in the middle of the window, and how far into it. `told`: the page it counted as. Forgotten when Enten closes. */
export const stripPlaces = new Map<string, { page: number; into: number; told: number }>();

/**
 * The address where a download is read while it still arrives (F120). Without `index` its first book.
 *
 * @example
 * ```ts
 * arrivingRoute(4, 1); // "/Read/Arriving/4/1"
 * ```
 */
export function arrivingRoute(torrentId: number, index?: number | null): string {
	return `/Read/Arriving/${String(torrentId)}${index === undefined || index === null ? "" : `/${String(index)}`}`;
}

/** The address is the reader's. */
export function onRead(): boolean {
	return window.location.hash.startsWith("#/Read/");
}
