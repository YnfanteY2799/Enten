import { formatSpeed, roughEta } from "@/utils/functions/helpers.ts";
import { isHeld, isUnfiled, liveState, progressOf } from "./index.ts";
import { heldParts, heldWhy } from "@/components/ui/safety/utils/held.ts";
import { isWaitingForSpace } from "./queueOrder.ts";

import type { Torrent, TorrentStats } from "@/api/Torrents/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

export type RowCopy = {
	/** What is happening, in one plain sentence. */
	sentence: string;
	/** The one number to look at: how much is here, its place in line, or how fast it is shared. `null` when there is none. */
	figure: string | null;
	/** What the number is about, or when it is ready. */
	status: string;
};

type RowCopyInput = {
	torrent: Torrent;
	stats: TorrentStats | undefined;
	/** Torrents that start before this one; `undefined` when it is not in the line. */
	ahead: number | undefined;
	locale: string;
	t: IntlState["t"];
};

/** What is held back, and why. */
export function heldSentence(error: string | null, t: IntlState["t"]): string {
	return t("downloads.row.held", { why: heldWhy(heldParts(error ?? "").code, t) });
}

/** Clock time `secs` from now, with the weekday when that is not today. */
function clockIn(secs: number, locale: string): string {
	const now = new Date();
	const at = new Date(now.getTime() + secs * 1000);
	const sameDay = at.toDateString() === now.toDateString();
	return at.toLocaleString(locale, { weekday: sameDay ? undefined : "short", hour: "numeric", minute: "2-digit" });
}

function arrivingCopy({ torrent, stats, locale, t }: RowCopyInput): RowCopy {
	const secs = stats?.etaSecs ?? null;
	const figure = `${Math.floor(progressOf(torrent, stats).fraction * 100)}%`;
	if (secs === null || !Number.isFinite(secs) || secs < 0) {
		const alone = stats !== undefined && stats.peers === 0;
		return { figure, sentence: t(alone ? "downloads.row.noPeers" : "downloads.row.arriving"), status: t("downloads.row.status.arriving") };
	}
	return {
		figure,
		sentence: secs < 45 ? t("downloads.row.arrivingSoon") : t("downloads.row.arrivingEta", { eta: roughEta(secs) }),
		// Days away is a guess, not a time to plan around.
		status: secs < 48 * 3600 ? t("downloads.row.status.readyAt", { time: clockIn(secs, locale) }) : t("downloads.row.status.arriving"),
	};
}

function queuedSentence({ torrent, ahead, t }: RowCopyInput): string {
	if (isWaitingForSpace(torrent)) return t("downloads.row.waitingSpace");
	return ahead === undefined || ahead === 0 ? t("downloads.row.next") : t("downloads.row.ahead", { count: ahead });
}

/**
 * The words of one row: a plain sentence and a short state.
 *
 * @example
 * ```ts
 * rowCopy({ torrent, stats, ahead: 0, locale: "en", t }); // { figure: "1", sentence: "Next in line for a free slot", status: "In line" }
 * ```
 */
export function rowCopy(input: RowCopyInput): RowCopy {
	const { torrent, stats, ahead, t } = input;
	const state = liveState(torrent, stats);
	const { fraction } = progressOf(torrent, stats);
	const share = `${Math.floor(fraction * 100)}%`;

	switch (state) {
		case "downloading":
			return arrivingCopy(input);
		case "metadata":
			return { figure: null, sentence: t("downloads.row.metadata"), status: t("downloads.row.status.arriving") };
		case "scanning":
			return { figure: share, sentence: t("downloads.row.scanning"), status: t("downloads.row.status.scanning") };
		case "queued":
			return { figure: ahead === undefined ? null : `#${ahead + 1}`, sentence: queuedSentence(input), status: t("downloads.row.status.queued") };
		case "paused":
			return {
				figure: share,
				status: t("downloads.row.status.paused"),
				sentence: fraction >= 1 ? t("downloads.row.restingDone") : t("downloads.row.resting", { pct: Math.floor(fraction * 100) }),
			};
		case "seeding":
			return { figure: formatSpeed(stats?.uploadBps ?? 0), sentence: t("downloads.row.sharing"), status: t("downloads.row.status.sharing") };
		case "completed":
			return { figure: null, sentence: t("downloads.row.done"), status: t("downloads.row.status.done") };
		case "error":
			return isHeld(torrent, state)
				? { figure: null, sentence: heldSentence(torrent.error, t), status: t("downloads.row.status.held") }
				: {
						figure: null,
						status: t("downloads.row.status.stopped"),
						sentence: t(isUnfiled(torrent, state) ? "downloads.row.unfiled" : "downloads.row.error"),
					};
		default: {
			const _exhaustive: never = state;
			return _exhaustive;
		}
	}
}
