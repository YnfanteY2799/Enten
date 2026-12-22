import { torrentInspect, type MetaFile, type TorrentMetadata } from "@/api/Torrents/index.ts";
import type { TorrentSource } from "@/utils/functions/addTorrent.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { queryOptions } from "@tanstack/react-query";

import type { SearchHit } from "@/api/Search/index.ts";

type FileLinks = Pick<SearchHit, "infohash" | "magnet" | "torrentUrl">;

/** A torrent read once, and the link that gave it: Get adds from a link known to work. */
export type ReadTorrent = { metadata: TorrentMetadata; from: TorrentSource };

/** A list read once stays for the session: reopening a row, the same release from another search, or its Get finds it at once. */
const KEEP_MS = 60 * 60_000;

/** Where the file list can come from: the source's `.torrent` first (seconds), then the magnet's peers (up to a minute and a half). */
export function fileLinks(hit: FileLinks): Array<TorrentSource> {
	const links: Array<TorrentSource> = [];
	if (hit.torrentUrl) links.push({ torrentUrl: hit.torrentUrl });
	if (hit.magnet) links.push({ magnet: hit.magnet });
	return links;
}

/** Tries each link in turn; `onTry` hears which one, and whether an earlier one failed. */
async function readTorrent(links: ReadonlyArray<TorrentSource>, onTry?: (link: TorrentSource, fallback: boolean) => void): Promise<ReadTorrent> {
	let failure: unknown = new Error("no link");
	for (const [index, link] of links.entries()) {
		onTry?.(link, index > 0);
		try {
			return { metadata: await torrentInspect(link), from: link };
		} catch (cause) {
			// The `.torrent` can fail (gone, refused) where the peers still answer.
			failure = cause;
		}
	}
	throw failure;
}

/**
 * One release's torrent, read without downloading or adding anything: its name, size and files. One query per infohash, shared by the
 * row's file list and its Get, so whichever asks first reads it and the other finds it (or joins the read still under way).
 *
 * @param links the order to try; the file list's own (`.torrent` first) when left out. Only used when the query actually reads.
 * @example
 * ```ts
 * const read = await client.fetchQuery(torrentReadOptions(hit, getLinks(hit, getFrom)));
 * ```
 */
export function torrentReadOptions(
	hit: FileLinks,
	links: ReadonlyArray<TorrentSource> = fileLinks(hit),
	onTry?: (link: TorrentSource, fallback: boolean) => void,
) {
	return queryOptions({
		queryKey: ["torrent-files", hit.infohash ?? hit.torrentUrl ?? hit.magnet ?? ""],
		queryFn: (): Promise<ReadTorrent> => readTorrent(links, onTry),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: KEEP_MS,
		retry: false,
	});
}

/**
 * The files inside a release, for a row's details. A list that is still coming keeps coming when its row closes, and the next opening
 * finds it.
 *
 * @example
 * ```ts
 * const files = useQuery(torrentFilesOptions(hit));
 * ```
 */
export function torrentFilesOptions(hit: FileLinks) {
	return queryOptions({
		...torrentReadOptions(hit),
		select: (read: ReadTorrent): Array<MetaFile> => read.metadata.files,
		enabled: fileLinks(hit).length > 0 && isTauriRuntime(),
	});
}
