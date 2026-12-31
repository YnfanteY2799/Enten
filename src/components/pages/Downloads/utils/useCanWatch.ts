import { WINDOWS } from "@/components/session/utils/players.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { fileKind } from "@/utils/functions/fileKind.ts";

import type { MetaFile, Torrent, TorrentState } from "@/api/Torrents/index.ts";

/** What a click opens: Enten's player or its reader. */
export type OpensAs = "watch" | "read";

const ARRIVES: ReadonlySet<TorrentState> = new Set(["queued", "downloading", "paused", "scanning"]);

/** What Enten's own reader opens. */
const READS = /\.(cbz|zip)$/i;

/**
 * Whether a download can be watched or read before it is in the Library (F120), all of it or one of its files, and which of the two. `null`: neither.
 * Enten's own player is only on Windows so far, and the user can switch each of them off. A folder of pages opens as a whole, not by its files.
 *
 * @example
 * ```ts
 * const canWatch = useCanWatch();
 * canWatch(torrent, "downloading"); // "watch" with a video in it, "read" with a book
 * canWatch(torrent, "downloading", file);
 * ```
 */
export default function useCanWatch(): (torrent: Torrent, state: TorrentState, file?: MetaFile) => OpensAs | null {
	// Hooks
	const { value: player } = useSettingsSlice("player");
	const { value: reader } = useSettingsSlice("reader");

	return (torrent, state, file) => {
		if (!ARRIVES.has(state) || torrent.completedAt !== null) return null;
		const files = (file ? [file] : torrent.files).filter(({ selected }) => selected);
		if (files.some(({ path }) => fileKind(path) === "video")) return WINDOWS && player.streamWhileDownloading ? "watch" : null;
		if (!reader.readWhileDownloading || !reader.builtin) return null;
		if (files.some(({ path }) => READS.test(path))) return "read";
		if (file) return null;
		// The cover of an album or of a novel is no chapter.
		const kinds = new Set(files.map(({ path }) => fileKind(path)));
		return kinds.has("image") && !kinds.has("book") && !kinds.has("audio") ? "read" : null;
	};
}
