import { FALLBACK_CODES, getLinks } from "@/components/pages/Search/utils/useSearchGet.ts";
import { startTorrentAdd, type PendingTorrent } from "@/utils/functions/addTorrent.ts";
import { ipcCode } from "@/utils/functions/helpers.ts";

import type { SearchHit } from "@/api/Search/index.ts";
import type { GetFrom } from "@/stores/settingsStore.ts";
import type { Mode } from "@/types/common.ts";

/**
 * Adds one release for a series: Safety first, then Downloads. The other link is tried when the first one cannot be read.
 *
 * @returns `null` when it was added, or the torrent that Safety wants the user to look at.
 *
 * @example
 * ```ts
 * const pending = await addRelease(release.hit, { mode: "anime", seriesId: 5, getFrom: "torrent" });
 * ```
 */
export default async function addRelease(hit: SearchHit, to: { mode: Mode; seriesId: number; getFrom: GetFrom }): Promise<PendingTorrent | null> {
	const links = getLinks(hit, to.getFrom);
	let failure: unknown = new Error("no link");
	for (const link of links) {
		try {
			return await startTorrentAdd({ ...link, sourceId: hit.sourceId, seriesId: to.seriesId }, to.mode);
		} catch (cause) {
			failure = cause;
			const code = ipcCode(cause);
			if (code === null || !FALLBACK_CODES.has(code)) break;
		}
	}
	throw failure;
}
