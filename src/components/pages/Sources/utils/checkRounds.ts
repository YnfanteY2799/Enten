import { LANE_SLOTS, type LaneSlot } from "./healthLane.ts";

import type { HealthCheck, Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

/** One time the sources were checked together: a *Check all*, or the scheduled look, asks them all within seconds. */
export type CheckRound = {
	/** When its first check ran, in Unix seconds. */
	at: number;
	/** Sources checked in it. */
	asked: number;
	answered: number;
	/** The middle answer time of those that answered; `null` when none did. */
	medianMs: number | null;
};

/** Checks closer together than this belong to one round. */
const ROUND_GAP_SEC = 10 * 60;

function median(values: ReadonlyArray<number>): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1 ? (sorted[mid] ?? null) : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

/**
 * The switched-on sources' stored checks, grouped into rounds, oldest first, at most `LANE_SLOTS` of them. A source checked twice in one
 * round counts once, by its newest check there.
 *
 * Why rounds and not one lane per source: one ribbon stays one ribbon with 3 sources or 30.
 *
 * @example
 * ```ts
 * checkRounds(sources, healthById); // [{ at: 1798180000, asked: 3, answered: 3, medianMs: 410 }, …]
 * ```
 */
export function checkRounds(sources: ReadonlyArray<Source>, healthById: Readonly<Record<string, SourceHealthSnapshot>>): Array<CheckRound> {
	const checks = sources
		.filter((source) => source.enabled)
		.flatMap((source) => (healthById[source.id]?.checks ?? []).map((check) => ({ id: source.id, check })))
		.sort((a, b) => a.check.at - b.check.at);
	const groups: Array<{ at: number; bySource: Map<string, HealthCheck> }> = [];
	for (const { id, check } of checks) {
		const last = groups[groups.length - 1];
		if (last && check.at - last.at <= ROUND_GAP_SEC) last.bySource.set(id, check);
		else groups.push({ at: check.at, bySource: new Map([[id, check]]) });
	}
	return groups.slice(-LANE_SLOTS).map(({ at, bySource }) => {
		const rows = [...bySource.values()];
		const times = rows.flatMap((check) => (check.ok && typeof check.latencyMs === "number" ? [check.latencyMs] : []));
		return { at, asked: rows.length, answered: rows.filter((check) => check.ok).length, medianMs: median(times) };
	});
}

/**
 * The rounds as a lane for `LaneChart`, from the newest end: a round where fewer than half answered is a miss; the others stand as tall
 * as their middle answer was fast.
 *
 * @example
 * ```ts
 * const { slots, checks } = roundLane(rounds);
 * ```
 */
export function roundLane(rounds: ReadonlyArray<CheckRound>): { slots: Array<LaneSlot>; checks: Array<HealthCheck | null> } {
	const pad = LANE_SLOTS - rounds.length;
	const slots: Array<LaneSlot> = Array<LaneSlot>(pad).fill(null);
	const checks: Array<HealthCheck | null> = Array<HealthCheck | null>(pad).fill(null);
	for (const round of rounds) {
		const ok = round.answered * 2 >= round.asked && round.answered > 0;
		slots.push(ok ? 1 : 0);
		checks.push({ at: round.at, ok, latencyMs: ok ? round.medianMs : null });
	}
	return { slots, checks };
}
