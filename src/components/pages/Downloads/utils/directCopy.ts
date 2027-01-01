import { formatSizeBytes, formatSpeed, roughEta } from "@/utils/functions/helpers.ts";
import { errorText, heldFile, isHeld, isUnfiled } from "./index.ts";
import { heldSentence } from "./rowCopy.ts";
import { isWaitingForConnection, isWaitingForSpace } from "./queueOrder.ts";

import type { DirectStats, DirectTransfer } from "@/api/Direct/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

type DirectCopyInput = {
	transfer: DirectTransfer;
	stats: DirectStats | undefined;
	/** Files that start before this one; `undefined` when it is not in the line. */
	ahead: number | undefined;
	/** Pause all, the VPN guard or the battery keeps every one of them waiting. */
	held: boolean;
	/** Files at once from one host. */
	perHost: number;
	t: IntlState["t"];
};

export type DirectProgress = {
	done: number;
	total: number | null;
	/** 0 to 1, or `null` when the host does not say how big it is. */
	fraction: number | null;
};

/** How much of a file is here. The list only hears about it when the file stops, so the live number goes first. */
export function directProgress(transfer: DirectTransfer, stats: DirectStats | undefined): DirectProgress {
	const total = stats?.totalBytes ?? transfer.sizeBytes;
	const done = stats?.doneBytes ?? transfer.doneBytes;
	return { done, total, fraction: total !== null && total > 0 ? Math.min(1, done / total) : null };
}

function sentenceOf({ transfer, ahead, held, perHost, t }: DirectCopyInput, pct: number): string {
	switch (transfer.state) {
		case "queued":
			if (held) return t("downloads.direct.row.held");
			if (isWaitingForSpace(transfer)) return t("downloads.row.waitingSpace");
			return ahead === undefined || ahead === 0 ? t("downloads.direct.row.next", { count: perHost }) : t("downloads.row.ahead", { count: ahead });
		case "paused":
			return transfer.resumable || transfer.doneBytes === 0 ? t("downloads.row.resting", { pct }) : t("downloads.direct.row.startsOver");
		case "scanning":
			return t("downloads.row.scanning");
		case "completed":
			return t("downloads.row.done");
		case "error":
			if (isHeld(transfer, transfer.state)) return heldSentence(transfer.error, t);
			return isUnfiled(transfer, transfer.state) ? t("downloads.row.unfiled") : t("downloads.row.error");
		default:
			return isWaitingForConnection(transfer) ? t("downloads.direct.row.waitingConnection") : t("downloads.direct.row.arriving");
	}
}

/**
 * The words of one direct download: a plain sentence, and the numbers under its line of ink.
 *
 * @example
 * ```ts
 * directCopy({ transfer, stats, ahead: undefined, held: false, perHost: 1, t }); // { sentence: "Coming straight from the host…", facts: ["64%", "6.2 MB/s"] }
 * ```
 */
export function directCopy(input: DirectCopyInput): { sentence: string; facts: Array<string> } {
	const { transfer, stats, t } = input;
	const { done, total, fraction } = directProgress(transfer, stats);
	const pct = Math.floor((fraction ?? 0) * 100);
	const share = fraction === null ? formatSizeBytes(done) : `${pct}%`;
	const size = total === null ? [] : [formatSizeBytes(total)];
	const sentence = sentenceOf(input, pct);

	switch (transfer.state) {
		case "downloading": {
			const eta = stats?.etaSecs ?? null;
			return {
				sentence,
				facts: [share, formatSpeed(stats?.downloadBps ?? 0), ...(eta === null ? [] : [t("downloads.direct.row.left", { eta: roughEta(eta) })])],
			};
		}
		case "error":
			// The sentence says why it is held. For the rest, why comes after what it means.
			if (isHeld(transfer, transfer.state)) return { sentence, facts: [...size, heldFile(transfer.error ?? "")].filter(Boolean) };
			return { sentence, facts: [...size, ...(transfer.error ? [errorText(transfer.error, t)] : [])] };
		case "completed":
		case "scanning":
			return { sentence, facts: size };
		default:
			return { sentence, facts: [share, ...size] };
	}
}
