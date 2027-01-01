import { heldParts, heldWhy } from "@/components/ui/safety/utils/held.ts";
import type { SafetyBadge } from "@/types/common.ts";
import { BYTES_PER_MB } from "@/utils/functions/helpers.ts";

import type { FileReport, SafetyReport } from "@/api/Safety/index.ts";
import type { DirectList } from "@/api/Direct/index.ts";
import type { Torrent, TorrentState, TorrentStats, TransferPriority } from "@/api/Torrents/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

export type DownloadsTab = "all" | "downloading" | "queued" | "paused" | "seeding" | "completed" | "direct" | "quarantine";

export const DOWNLOADS_TABS: ReadonlyArray<DownloadsTab> = ["all", "downloading", "queued", "paused", "seeding", "completed", "direct", "quarantine"];

/** Most urgent first. */
export const TRANSFER_PRIORITIES: ReadonlyArray<TransferPriority> = ["high", "normal", "low"];

/** Demo queue when the webview is not talking to Tauri. */
export const DEMO_TORRENTS: Array<Torrent> = [
	{
		id: 1,
		infohash: "abcdef0123456789abcdef0123456789abcdef01",
		name: "[SubsPlease] Frieren - 01 (1080p)",
		state: "downloading",
		savePath: "C:/Downloads/Enten",
		queuePos: 0,
		sizeBytes: 1_400_000_000,
		doneBytes: 420_000_000,
		uploadedBytes: 12_000_000,
		error: null,
		boosted: false,
		options: { limitKbps: null, priority: "normal", seedUntil: "default", share: null },
		addedAt: Date.now() - 60_000,
		completedAt: null,
		files: [
			{ index: 0, path: "Frieren - 01.mkv", sizeBytes: 1_390_000_000, selected: true },
			{ index: 1, path: "readme.txt", sizeBytes: 1_200, selected: true },
		],
	},
	{
		id: 2,
		infohash: "fedcba9876543210fedcba9876543210fedcba98",
		name: "[Group] Batch S01 (1080p)",
		state: "queued",
		savePath: "C:/Downloads/Enten",
		queuePos: 1,
		sizeBytes: 12_000_000_000,
		doneBytes: 0,
		uploadedBytes: 0,
		error: null,
		boosted: false,
		options: { limitKbps: null, priority: "normal", seedUntil: "default", share: null },
		addedAt: Date.now() - 120_000,
		completedAt: null,
		files: [{ index: 0, path: "S01.mkv", sizeBytes: 12_000_000_000, selected: true }],
	},
	{
		id: 3,
		infohash: "1122334455667788990011223344556677889900",
		name: "Finished show — S01E12",
		state: "seeding",
		savePath: "C:/Downloads/Enten",
		queuePos: null,
		sizeBytes: 800_000_000,
		doneBytes: 800_000_000,
		uploadedBytes: 1_040_000_000,
		error: null,
		boosted: false,
		options: { limitKbps: null, priority: "normal", seedUntil: "default", share: null },
		addedAt: Date.now() - 86_400_000,
		completedAt: Date.now() - 3_600_000,
		files: [{ index: 0, path: "E12.mkv", sizeBytes: 800_000_000, selected: true }],
	},
];

export const DEMO_STATS: Record<number, TorrentStats> = {
	1: {
		id: 1,
		state: "downloading",
		progressBytes: 420_000_000,
		totalBytes: 1_400_000_000,
		uploadedBytes: 12_000_000,
		doneFraction: 0.3,
		downloadBps: 2_500_000,
		uploadBps: 120_000,
		peers: 18,
		seeds: 6,
		etaSecs: 392,
		fileProgress: [420_000_000, 1_200],
		watchable: true,
	},
	2: {
		id: 2,
		state: "queued",
		progressBytes: 0,
		totalBytes: 12_000_000_000,
		uploadedBytes: 0,
		doneFraction: 0,
		downloadBps: 0,
		uploadBps: 0,
		peers: 0,
		seeds: 0,
		etaSecs: null,
		fileProgress: [0],
		watchable: false,
	},
	3: {
		id: 3,
		state: "seeding",
		progressBytes: 800_000_000,
		totalBytes: 800_000_000,
		uploadedBytes: 1_040_000_000,
		doneFraction: 1,
		downloadBps: 0,
		uploadBps: 80_000,
		peers: 4,
		seeds: 1,
		etaSecs: null,
		fileProgress: [800_000_000],
		watchable: false,
	},
};

export const DEMO_DIRECT: DirectList = {
	hold: null,
	transfers: [
		{
			id: 1,
			host: "mega.nz",
			url: "https://mega.nz/file/frieren-29",
			name: "[Demo] Frieren - 29 (1080p).mkv",
			state: "paused",
			queuePos: null,
			sizeBytes: 1_300_000_000,
			doneBytes: 832_000_000,
			resumable: true,
			error: null,
			addedAt: Date.now() - 60_000,
			completedAt: null,
			boosted: false,
			folder: null,
		},
	],
};

export function parseDownloadsTab(value: string | null): DownloadsTab {
	return DOWNLOADS_TABS.find((tab) => tab === value) ?? "all";
}

/** A torrent, or a file that comes straight from a host: what the order and the tabs need to know about either. */
export type QueueRow = Pick<Torrent, "id" | "error" | "queuePos">;

/** Stopped by the Safety Check. Its files stay locked in the quarantine folder, and it cannot be resumed. */
export function isHeld(torrent: Pick<QueueRow, "error">, state: TorrentState): boolean {
	return state === "error" && (torrent.error?.startsWith("safety:") ?? false);
}

/** Checked and fine, but it could not be moved to the library. Resume moves it again. */
export function isUnfiled(torrent: Pick<QueueRow, "error">, state: TorrentState): boolean {
	return state === "error" && (torrent.error?.startsWith("filing:") ?? false);
}

/** The file that is meant, for the eye: `Vol 1.cbz › setup.exe`. Empty when it is about the whole download. */
export function heldFile(error: string): string {
	const { file } = heldParts(error);
	return (file ?? "").split(/[/\\]/).slice(-2).join(" › ");
}

const FILING_REASONS = ["file_missing", "folder_missing", "no_permission", "disk_full", "removed"] as const;

/** Why a download stopped: our words for the library's reasons and the Safety Check's, the engine's own for the rest. */
export function errorText(error: string, t: IntlState["t"]): string {
	const [, kind, detail = ""] = /^(?:(safety|filing):\s*)?(.*)$/s.exec(error) ?? [];
	if (kind === "safety") return [heldWhy(heldParts(error).code, t), heldFile(error)].filter(Boolean).join(" · ");
	if (kind !== "filing") return detail.replace(/_/g, " ");
	return t(`downloads.filing.${FILING_REASONS.find((reason) => reason === detail) ?? "other"}`);
}

/**
 * Every download is in `all` and in one tab for its state. One that stopped on an error waits for the user, so it sits with the paused ones.
 *
 * Trap: `direct` is about where a file comes from, not about its state. Torrents are never in it.
 */
export function tabMatches(tab: DownloadsTab, torrent: Pick<QueueRow, "error">, state: TorrentState): boolean {
	switch (tab) {
		case "all":
			return true;
		case "downloading":
			return state === "downloading" || state === "metadata" || state === "scanning";
		case "queued":
			return state === "queued";
		case "paused":
			return state === "paused" || (state === "error" && !isHeld(torrent, state));
		case "seeding":
			return state === "seeding";
		case "completed":
			return state === "completed";
		case "quarantine":
			return isHeld(torrent, state);
		case "direct":
			return false;
		default: {
			const _exhaustive: never = tab;
			return _exhaustive;
		}
	}
}

/** What the engine says each running torrent is doing, by id. Without the numbers that change every second: see `utils/liveStats.ts`. */
export type LiveStates = Readonly<Record<number, Pick<TorrentStats, "state">>>;

export function liveState(torrent: Pick<Torrent, "state">, stats: Pick<TorrentStats, "state"> | undefined): TorrentState {
	return stats?.state ?? torrent.state;
}

export function filterTorrents(torrents: ReadonlyArray<Torrent>, states: LiveStates, tab: DownloadsTab): Array<Torrent> {
	return torrents.filter((torrent) => tabMatches(tab, torrent, liveState(torrent, states[torrent.id])));
}

export function tabCounts<T extends QueueRow>(rows: ReadonlyArray<T>, stateOf: (row: T) => TorrentState): Record<DownloadsTab, number> {
	const counts: Record<DownloadsTab, number> = { all: 0, downloading: 0, queued: 0, paused: 0, seeding: 0, completed: 0, direct: 0, quarantine: 0 };
	for (const row of rows) {
		const state = stateOf(row);
		for (const tab of DOWNLOADS_TABS) {
			if (tabMatches(tab, row, state)) counts[tab] += 1;
		}
	}
	return counts;
}

/** Two sets of counts added up: the torrents and the direct downloads. */
export function addCounts(a: Record<DownloadsTab, number>, b: Record<DownloadsTab, number>): Record<DownloadsTab, number> {
	const sum = { ...a };
	for (const tab of DOWNLOADS_TABS) sum[tab] += b[tab];
	return sum;
}

/** How much of it is here. The files the user left out do not count: they never come. */
export function progressOf(torrent: Torrent, stats: TorrentStats | undefined): { done: number; total: number; fraction: number } {
	const picked = torrent.files.reduce((sum, file) => sum + (file.selected ? file.sizeBytes : 0), 0);
	const total = stats?.totalBytes ?? (picked || (torrent.sizeBytes ?? 0));
	const done = stats?.progressBytes ?? torrent.doneBytes;
	const fraction = stats ? stats.doneFraction : total > 0 ? done / total : 0;
	return { done, total, fraction: Math.min(1, Math.max(0, fraction)) };
}

/** Megabytes per second with one decimal, without the unit: the hero prints that smaller. */
export function mbpsValue(bps: number): string {
	return (!Number.isFinite(bps) || bps <= 0 ? 0 : bps / BYTES_PER_MB).toFixed(1);
}

/** Map a Safety report to a row badge. */
export function badgeFromReport(report: SafetyReport | null | undefined): SafetyBadge {
	if (!report) return "unchecked";
	if (report.blocked || report.files.some((file) => file.decision === "block")) return "blocked";
	if (report.files.some((file) => file.decision === "deselect" || !file.selected)) return "skipped";
	return "clean";
}

export function fileBadge(file: FileReport | undefined, hasReport: boolean): SafetyBadge {
	if (!hasReport || !file) return "unchecked";
	if (file.decision === "block") return "blocked";
	if (file.decision === "deselect" || !file.selected) return "skipped";
	return "clean";
}

export function canPause(state: TorrentState): boolean {
	return state === "downloading" || state === "metadata" || state === "scanning" || state === "seeding" || state === "queued";
}

/**
 * Trap: a queued torrent is left out on purpose. With no free slot, resuming it only sends it to the back of the line.
 * Its row offers the front of the line instead.
 */
export function canResume(torrent: Pick<QueueRow, "error">, state: TorrentState): boolean {
	return state === "paused" || (state === "error" && !isHeld(torrent, state));
}
