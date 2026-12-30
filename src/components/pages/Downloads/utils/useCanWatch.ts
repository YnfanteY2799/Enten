import { WINDOWS } from "@/components/session/utils/players.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { fileKind } from "@/utils/functions/fileKind.ts";

import type { MetaFile, Torrent, TorrentState } from "@/api/Torrents/index.ts";

const ARRIVES: ReadonlySet<TorrentState> = new Set(["queued", "downloading", "paused", "scanning"]);

/**
 * Whether a download can be watched before it is in the Library (F120), all of it or one of its files. Enten's own player is only on Windows so
 * far, and the user can switch this off.
 *
 * @example
 * ```ts
 * const canWatch = useCanWatch();
 * canWatch(torrent, "downloading"); // true with a video in it
 * canWatch(torrent, "downloading", file);
 * ```
 */
export default function useCanWatch(): (torrent: Torrent, state: TorrentState, file?: MetaFile) => boolean {
	// Hooks
	const { value: player } = useSettingsSlice("player");

	return (torrent, state, file) =>
		WINDOWS &&
		player.streamWhileDownloading &&
		ARRIVES.has(state) &&
		torrent.completedAt === null &&
		(file ? [file] : torrent.files).some(({ path, selected }) => selected && fileKind(path) === "video");
}
