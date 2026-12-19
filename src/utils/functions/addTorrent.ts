import { torrentAdd, torrentInspect, type Torrent } from "@/api/Torrents/index.ts";
import { safetyEvaluate, type SafetyReport } from "@/api/Safety/index.ts";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

export type TorrentSource = { magnet?: string; torrentPath?: string };

/** An inspected torrent that Safety wants the user to confirm (or that it blocked). */
export type PendingTorrent = TorrentSource & { name: string; report: SafetyReport };

function needsConfirm(report: SafetyReport): boolean {
	return (
		report.blocked ||
		report.warnings.length > 0 ||
		report.files.some((file) => !file.selected || file.decision === "deselect" || file.decision === "block")
	);
}

function selectedFileIndexes(report: SafetyReport): Array<number> {
	return report.files.filter((file) => file.selected && file.decision !== "block").map((file) => file.index);
}

/** Add a torrent whose report the user has accepted. */
export function addInspectedTorrent({ magnet, torrentPath, report }: PendingTorrent): Promise<Torrent> {
	return torrentAdd({ magnet, torrentPath, fileIndexes: selectedFileIndexes(report) });
}

/**
 * The one way to add a torrent from the UI: inspect, run Safety, then add it when the report is clean.
 *
 * @returns `null` when the torrent was added, or the pending torrent to show in `GetConfirmDialog`.
 * On confirm, pass it to {@link addInspectedTorrent}.
 *
 * @example
 * ```ts
 * const pending = await startTorrentAdd({ magnet }, mode);
 * if (pending) setPending(pending);
 * ```
 */
export async function startTorrentAdd(source: TorrentSource, mode: Mode, onReport?: (report: SafetyReport) => void): Promise<PendingTorrent | null> {
	const metadata = await torrentInspect(source);
	const report = await safetyEvaluate(metadata, mode);
	onReport?.(report);
	const inspected: PendingTorrent = { ...source, name: metadata.name, report };
	if (needsConfirm(report)) return inspected;
	await addInspectedTorrent(inspected);
	return null;
}
