import { formatSizeBytes } from "./helpers.ts";

import type { Torrent, TorrentStats } from "@/api/Torrents/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** Below a tenth of its size, how many times that is says nothing. */
const SMALLEST_RATIO = 0.1;

/** What was asked for of it: the seed goal is a multiple of this. */
function wantedBytes(torrent: Torrent, stats: TorrentStats | undefined): number {
	if (stats && stats.totalBytes > 0) return stats.totalBytes;
	const wanted = torrent.files.reduce((sum, file) => (file.selected ? sum + file.sizeBytes : sum), 0);
	return wanted || (torrent.sizeBytes ?? 0);
}

/**
 * How much of a torrent others got from this computer, ever, and how many times its size that is once it is a tenth. `null` while nobody got anything.
 *
 * @example
 * ```ts
 * sentWords(torrent, stats, "en", t); // "4.2 GB sent, 1.3 times its size"
 * ```
 */
export function sentWords(torrent: Torrent | undefined, stats: TorrentStats | undefined, locale: string, t: IntlState["t"]): string | null {
	// The row is written every 30 seconds, the stats come every second.
	const sent = Math.max(torrent?.uploadedBytes ?? 0, stats?.uploadedBytes ?? 0);
	if (!torrent || sent <= 0) return null;
	const size = formatSizeBytes(sent);
	const wanted = wantedBytes(torrent, stats);
	const ratio = wanted > 0 ? sent / wanted : 0;
	if (ratio < SMALLEST_RATIO) return t("downloads.sent", { size });
	const times = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ratio);
	return t("downloads.sentTimes", { size, times });
}
