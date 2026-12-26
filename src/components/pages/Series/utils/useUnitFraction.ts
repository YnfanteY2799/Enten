import { useTransfersStore } from "@/stores/transfersStore.ts";

import type { Unit } from "@/api/Library/index.ts";

/**
 * How far a unit's download is, 0 to 1, live. For a pack it is the whole torrent.
 *
 * @example
 * ```ts
 * const fraction = useUnitFraction(unit.download);
 * ```
 */
export default function useUnitFraction(download: Unit["download"]): number {
	return useTransfersStore((state) => {
		if (!download) return 0;
		if (download.kind === "torrent") return state.stats[download.id]?.doneFraction ?? download.fraction;
		const live = state.directStats[download.id];
		return live?.totalBytes ? Math.min(1, live.doneBytes / live.totalBytes) : download.fraction;
	});
}
