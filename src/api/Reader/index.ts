import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

/** A program for comics this computer has. */
export type ReaderFound = { name: string; path: string };

export const readerDetectOptions = queryOptions({
	queryKey: ["reader", "found"] as const,
	queryFn: () => invoke<Array<ReaderFound>>("reader_detect"),
	staleTime: 60_000,
});

/** Opens a chapter or a volume in the user's manga program (`reader.external`). `name: null`: the one this computer uses for such files. */
export function readerOpen(fileId: number): Promise<{ name: string | null }> {
	return invoke("reader_open", { fileId });
}
