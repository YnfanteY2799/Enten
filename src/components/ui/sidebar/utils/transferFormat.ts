import { formatSizeBytes } from "@/utils/functions/helpers.ts";

import type { PowerTone } from "@/components/pages/Downloads/utils/usePowerRule.ts";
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

/** Colour of the line that says what decides the speed. */
export const POWER_TEXT: Record<PowerTone, string> = {
	full: "text-muted-foreground",
	slow: "text-sky-600 dark:text-sky-400",
	paused: "text-amber-600 dark:text-amber-400",
};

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
