import { LIMITED_SPEED, type ScheduleNow } from "@/utils/functions/schedule.ts";
import { formatSizeBytes } from "@/utils/functions/helpers.ts";

import type { Transfer } from "@/types/common.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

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

export function transferStateLabel(state: Transfer["state"], t: IntlState["t"]): string {
	return t(`sidebar.transfer.${state}`);
}

/** "1.2 GB of 4 GB", or that the size is still unknown. */
export function transferSizeLabel({ doneBytes, totalBytes }: Transfer, t: IntlState["t"]): string {
	if (totalBytes === null || totalBytes <= 0) return t("sidebar.transfer.resolving");
	return t("sidebar.transfer.size", { done: formatSizeBytes(doneBytes), total: formatSizeBytes(totalBytes) });
}

/** What the download schedule does right now: full speed, limited or paused. */
export function scheduleLabel({ cell }: ScheduleNow, t: IntlState["t"]): string {
	if (cell === 2) return t("sidebar.schedule.paused");
	return cell === 1 ? t("sidebar.schedule.limited", { speed: `${String(LIMITED_SPEED)} MB/s` }) : t("sidebar.schedule.full");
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
