import { directAdd, directInspect } from "@/api/Direct/index.ts";
import { torrentAdd, torrentInspect, type TorrentMetadata } from "@/api/Torrents/index.ts";
import { safetyEvaluate, type SafetyReport } from "@/api/Safety/index.ts";

import type { Mode } from "@/types/common.ts";

/**
 * Where a download comes from. `url` is a plain file on a host; the rest are torrents, `torrentUrl` being a source's `.torrent` link.
 * `sourceId` is the source whose search result it is, for that source's tally. `seriesId` is the series it was got for.
 */
export type TorrentSource = { magnet?: string; torrentPath?: string; torrentUrl?: string; url?: string; sourceId?: string; seriesId?: number };

/** An inspected torrent that Safety wants the user to confirm (or that it blocked). */
export type PendingTorrent = TorrentSource & { name: string; report: SafetyReport };

function needsConfirm(report: SafetyReport): boolean {
	return (
		report.blocked || report.warnings.length > 0 || report.files.some((file) => !file.selected || file.decision === "deselect" || file.decision === "block")
	);
}

function selectedFileIndexes(report: SafetyReport): Array<number> {
	return report.files.filter((file) => file.selected && file.decision !== "block").map((file) => file.index);
}

/** Add a torrent, or a file, whose report the user has accepted. */
export async function addInspectedTorrent({ magnet, torrentPath, torrentUrl, url, sourceId, seriesId, report }: PendingTorrent): Promise<void> {
	if (url === undefined) await torrentAdd({ magnet, torrentPath, torrentUrl, sourceId, seriesId, fileIndexes: selectedFileIndexes(report) });
	else await directAdd(url, report.mode, seriesId);
}

/** A link is one file. When Safety leaves that one out there is nothing left to add, so the whole link is blocked. */
async function inspectUrl(url: string, mode: Mode): Promise<{ name: string; report: SafetyReport }> {
	const metadata = await directInspect(url, mode);
	const report = await safetyEvaluate(metadata, mode);
	return { name: metadata.name, report: { ...report, blocked: report.blocked || report.files.every((file) => !file.selected) } };
}

async function inspectTorrent(source: TorrentSource, mode: Mode): Promise<{ name: string; report: SafetyReport }> {
	const metadata = await torrentInspect(source);
	return { name: metadata.name, report: await safetyEvaluate(metadata, mode) };
}

/**
 * The one way to add a download from the UI: inspect, run Safety, then add it when the report is clean.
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
	const { name, report } = source.url === undefined ? await inspectTorrent(source, mode) : await inspectUrl(source.url, mode);
	onReport?.(report);
	const inspected: PendingTorrent = { ...source, name, report };
	if (needsConfirm(report)) return inspected;
	await addInspectedTorrent(inspected);
	return null;
}

/**
 * {@link startTorrentAdd} for a torrent already read (a search row's file list): Safety and the add, without reading it again.
 *
 * @example
 * ```ts
 * const pending = await startReadTorrentAdd({ torrentUrl }, metadata, mode);
 * ```
 */
export async function startReadTorrentAdd(source: TorrentSource, metadata: TorrentMetadata, mode: Mode): Promise<PendingTorrent | null> {
	const inspected: PendingTorrent = { ...source, name: metadata.name, report: await safetyEvaluate(metadata, mode) };
	if (needsConfirm(inspected.report)) return inspected;
	await addInspectedTorrent(inspected);
	return null;
}
