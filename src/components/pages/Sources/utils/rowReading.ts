import { checkedWhen, failWords, lacksKey, latencyText, sourceTone, type SourceTone } from "./index.ts";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

type Translate = IntlState["t"];

/** What a source's row says about how it answers, in words. */
export type RowReading = {
	tone: SourceTone;
	/** Switched off: Search skips it. */
	resting: boolean;
	/** How it is doing. Ends with a full stop only when nothing follows it. */
	status: string;
	/** Why it is not answering, in plain words. Empty when it answers, or gave no reason. */
	error: string;
	/** The raw text `error` came from. */
	rawError: string;
	/** Its typical answer time, or the word that stands in for one. */
	answer: string;
	/** When it was last checked. */
	when: string;
	/** The part of its checks it answered, 0 to 1. `null` before the first check. */
	answered: number | null;
	/** It cannot work before it is given its key. `status` says so. */
	needsKey: boolean;
};

function statusOf(source: Source, tone: SourceTone, t: Translate): string {
	if (tone !== "off" && lacksKey(source)) return t("sources.row.status.needsKey");
	if (tone === "off" && source.waitsToAnswer) return t("sources.row.status.waits");
	switch (tone) {
		case "ok":
			return t("sources.row.status.ok");
		case "slow":
			return t("sources.row.status.slow");
		case "failing":
			return t("sources.row.status.failing");
		default:
			return t("sources.row.status.off");
	}
}

/** The stored reason, else what the last check from this page said. A note that is only an answer time is no reason. */
function errorOf(health: SourceHealthSnapshot | undefined, testNote: string | null, t: Translate): string {
	const stored = failWords(health?.lastReason, health?.lastError, t);
	if (stored) return stored;
	return testNote && !/^\d+ ms$/.test(testNote) ? testNote : "";
}

function answerOf(tone: SourceTone, checks: number, health: SourceHealthSnapshot | undefined, t: Translate): string {
	if (tone === "off") return t("sources.lanes.reading.resting");
	if (checks === 0) return "—";
	if (tone === "failing") return t("sources.lanes.reading.failing");
	const ms = health?.medianMs ?? health?.lastLatencyMs ?? null;
	return ms === null ? t("sources.lanes.reading.answered") : latencyText(ms, t);
}

/**
 * Puts a source's health into the words its row shows. `testNote` is what the last check from this page said.
 *
 * @example
 * ```ts
 * const reading = rowReading(source, health, testNotes[source.id] ?? null, t);
 * reading.answer; // "240 ms"
 * ```
 */
export function rowReading(source: Source, health: SourceHealthSnapshot | undefined, testNote: string | null, t: Translate): RowReading {
	const tone = sourceTone(source);
	const failing = tone === "failing";
	const checks = health?.checkCount ?? health?.history.filter((height) => height > 0).length ?? 0;
	const needsKey = tone !== "off" && lacksKey(source);
	const status = statusOf(source, tone, t);
	const error = failing && !needsKey ? errorOf(health, testNote, t) : "";
	return {
		tone,
		resting: tone === "off",
		status: error || tone === "ok" || tone === "slow" ? status.replace(/\.$/, "") : status,
		error,
		rawError: (failing && health?.lastError?.trim()) || error,
		answer: answerOf(tone, checks, health, t),
		when: checks === 0 ? t("sources.row.never") : t("sources.row.checked", { when: checkedWhen(health?.checkedAt, t) }),
		needsKey,
		answered: checks > 0 && health?.answeredPct !== undefined ? health.answeredPct / 100 : null,
	};
}
