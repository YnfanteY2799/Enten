import { torrentInspect, type MetaFile } from "@/api/Torrents/index.ts";
import type { TorrentSource } from "@/utils/functions/addTorrent.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { queryOptions } from "@tanstack/react-query";

import type { SearchHit } from "@/api/Search/index.ts";

type FileLinks = Pick<SearchHit, "infohash" | "magnet" | "torrentUrl">;

/** A list read once stays for the session: reopening a row, or the same release from another search, shows it at once. */
const KEEP_MS = 60 * 60_000;

/** Where the file list can come from: the source's `.torrent` first (seconds), then the magnet's peers (up to a minute and a half). */
export function fileLinks(hit: FileLinks): Array<TorrentSource> {
	const links: Array<TorrentSource> = [];
	if (hit.torrentUrl) links.push({ torrentUrl: hit.torrentUrl });
	if (hit.magnet) links.push({ magnet: hit.magnet });
	return links;
}

/**
 * The files inside a release, read without downloading or adding anything. One query per infohash, so a list that is still
 * coming keeps coming when its row closes, and the next opening finds it.
 *
 * @example
 * ```ts
 * const files = useQuery(torrentFilesOptions(hit));
 * ```
 */
export function torrentFilesOptions(hit: FileLinks) {
	const links = fileLinks(hit);
	return queryOptions({
		queryKey: ["torrent-files", hit.infohash ?? hit.torrentUrl ?? hit.magnet ?? ""],
		queryFn: async (): Promise<Array<MetaFile>> => {
			let failure: unknown = new Error("no link");
			for (const link of links) {
				try {
					return (await torrentInspect(link)).files;
				} catch (cause) {
					// The `.torrent` can fail (gone, refused) where the peers still answer.
					failure = cause;
				}
			}
			throw failure;
		},
		enabled: links.length > 0 && isTauriRuntime(),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: KEEP_MS,
		retry: false,
	});
}
