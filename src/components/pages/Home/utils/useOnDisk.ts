import { useTransfersStore } from "@/stores/transfersStore.ts";

import type { SearchHit } from "@/api/Search/index.ts";

/** Where a listed release is on this computer. `pct` counts while it arrives. */
export type OnDisk = { torrentId: number; state: "here" | "arriving" | "waiting" | "paused" | "checking" | "stopped"; pct: number };

/** The hash in the link stands in for sources that do not list it. */
export function hashOf(release: SearchHit | undefined): string | null {
	const hash = release?.infohash ?? release?.magnet?.match(/btih:([0-9a-f]{40})/i)?.[1];
	return hash?.toLowerCase() ?? null;
}

/**
 * Whether you already have a release a source lists, live: it counts up while it arrives and says so when it is here. `null` when it is not
 * among your downloads. The shell keeps the list (`transfersStore`), so this asks for nothing.
 *
 * @example
 * ```ts
 * const onDisk = useOnDisk(item.release);
 * ```
 */
export default function useOnDisk(release: SearchHit | undefined): OnDisk | null {
	// Constants
	const hash = hashOf(release);

	// Hooks
	const torrent = useTransfersStore(({ torrents }) => (hash === null ? undefined : torrents.find((one) => one.infohash.toLowerCase() === hash)));
	const live = useTransfersStore(({ stats }) => (torrent ? stats[torrent.id] : undefined));

	if (!torrent) return null;
	const base = { torrentId: torrent.id, pct: Math.floor((live?.doneFraction ?? (torrent.sizeBytes ? torrent.doneBytes / torrent.sizeBytes : 0)) * 100) };
	switch (live?.state ?? torrent.state) {
		case "completed":
		case "seeding":
			return { ...base, state: "here" };
		case "downloading":
			return { ...base, state: "arriving" };
		case "scanning":
			return { ...base, state: "checking" };
		case "paused":
			return { ...base, state: "paused" };
		case "error":
			return { ...base, state: "stopped" };
		default:
			return { ...base, state: "waiting" };
	}
}
