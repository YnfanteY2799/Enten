import type { Transfer } from "@/types/common.ts";

const TITLE_SPLIT = /\s+[—–-]\s+/;

type TransferTotals = { active: number; queued: number; paused: number; bps: number; pct: number };
type TransferTitleParts = { name: string; episode?: string };

/** Split a title like "Frieren — S2E04" into the series name and episode tag. */
export function splitTransferTitle(title: string): TransferTitleParts {
	const parts = title.split(TITLE_SPLIT);
	if (parts.length < 2) return { name: title };
	const [name, ...rest] = parts;
	return { name, episode: rest.join(" — ") };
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
	const bps = active.reduce((sum, transfer) => sum + transfer.bps, 0);
	const pct = active.length > 0 ? active.reduce((sum, transfer) => sum + transfer.pct, 0) / active.length : 0;
	return {
		active: active.length,
		queued: transfers.filter((transfer) => transfer.state === "queued").length,
		paused: transfers.filter((transfer) => transfer.state === "paused").length,
		bps,
		pct,
	};
}
