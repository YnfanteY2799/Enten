import type { Transfer } from "./types.ts";

const TITLE_SPLIT = /\s+[—–-]\s+/;
const SIZE_TOKEN = "([\\d.]+\\s*[KMGT]B)";
const SIZE_PART = /^([\d.]+)\s*(KB|MB|GB|TB)$/i;
const PROGRESS_LABEL = new RegExp(`^${SIZE_TOKEN}\\s+of\\s+${SIZE_TOKEN}$`, "i");
const TO_MB: Record<string, number> = { KB: 1 / 1024, MB: 1, GB: 1024, TB: 1024 * 1024 };

export type TransferTitleParts = { name: string; episode?: string };

export type TransferTotals = {
	active: number;
	queued: number;
	paused: number;
	speed: number;
	pct: number;
};

/** Split a title like "Frieren — S2E04" into the series name and episode tag. */
export function splitTransferTitle(title: string): TransferTitleParts {
	const parts = title.split(TITLE_SPLIT);
	if (parts.length < 2) return { name: title };
	const [name, ...rest] = parts;
	return { name, episode: rest.join(" — ") };
}

function parseMb(token: string): number | undefined {
	const match = token.trim().match(SIZE_PART);
	if (!match) return undefined;
	const unit = match[2].toUpperCase();
	return Number(match[1]) * (TO_MB[unit] ?? 1);
}

/** Read "340 MB of 1.2 GB" into megabytes. Other labels (e.g. "Queued") yield nothing. */
export function parseProgressLabel(label: string): { doneMb?: number; totalMb?: number } {
	const match = label.match(PROGRESS_LABEL);
	if (!match) return {};
	return { doneMb: parseMb(match[1]), totalMb: parseMb(match[2]) };
}

function formatDuration(seconds: number): string {
	const total = Math.max(0, Math.round(seconds));
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const secs = total % 60;
	if (hours > 0) return `${String(hours)}h ${String(minutes)}m`;
	if (minutes > 0) return `${String(minutes)}m ${String(secs)}s`;
	return `${String(secs)}s`;
}

/** Remaining size / speed, when both can be read from the transfer. */
export function transferEta(transfer: Transfer): string | undefined {
	if (transfer.state !== "downloading" || transfer.speed <= 0) return undefined;
	const { doneMb, totalMb } = parseProgressLabel(transfer.label);
	if (doneMb === undefined || totalMb === undefined || totalMb <= doneMb) return undefined;
	return formatDuration((totalMb - doneMb) / transfer.speed);
}

export function transferStateLabel(state: Transfer["state"]): string {
	switch (state) {
		case "downloading":
			return "Downloading";
		case "paused":
			return "Paused";
		default:
			return "Queued";
	}
}

export function transferTotals(transfers: ReadonlyArray<Transfer>): TransferTotals {
	const active = transfers.filter((transfer) => transfer.state === "downloading");
	const speed = active.reduce((sum, transfer) => sum + transfer.speed, 0);
	const pct = active.length > 0 ? active.reduce((sum, transfer) => sum + transfer.pct, 0) / active.length : 0;
	return {
		active: active.length,
		queued: transfers.filter((transfer) => transfer.state === "queued").length,
		paused: transfers.filter((transfer) => transfer.state === "paused").length,
		speed,
		pct,
	};
}

export function formatSpeed(speed: number): string {
	return `${speed.toFixed(1)} MB/s`;
}
