import { isAsked } from "./index.ts";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

/** Fewer checks than this say too little: such a source keeps its place. */
export const SUGGEST_MIN_CHECKS = 6;

/** One side of the suggestion's comparison: what its newest checks say. */
export type SuggestedSide = { source: Source; answeredPct: number; medianMs: number | null };

/** A better order for *In order* Search (F84), and the clearest reason for it. */
export type OrderSuggestion = {
	/** Every source of the mode, in the suggested order. */
	ids: Array<string>;
	/** The source that would be asked earlier, and the one it would go ahead of. */
	lead: SuggestedSide;
	behind: SuggestedSide;
	/** How many sources change place. */
	moved: number;
};

/**
 * Wide bands, so a miss or two never reorders anything: 95 % and up (one miss in the 24) is as good as 100 %, then
 * 85 %, 70 %, 50 %, and under.
 */
function reliability(pct: number): number {
	const band = [95, 85, 70, 50].findIndex((floor) => pct >= floor);
	return band < 0 ? 4 : band;
}

/** Wide speed bands, so 300 ms and 320 ms never trade places; 600 ms is where a source reads *slow*. */
function speed(ms: number | null): number {
	if (ms === null) return 4;
	if (ms < 400) return 0;
	if (ms < 600) return 1;
	if (ms < 1500) return 2;
	return 3;
}

function sideOf(source: Source, health: SourceHealthSnapshot): SuggestedSide {
	return { source, answeredPct: health.answeredPct ?? 0, medianMs: health.medianMs ?? null };
}

/**
 * The order *In order* Search would do better with: sources that answer more often first, then faster ones, from their
 * newest checks (the figures `sources/health.rs` takes over its window). `null` when the order is already as good.
 *
 * Only switched-on sources with at least `SUGGEST_MIN_CHECKS` checks move, and only among the places such sources hold:
 * resting ones, *Always ask* ones (asked at the start whatever their place) and ones too new to judge keep theirs.
 * Ties keep the user's order, so the suggestion only ever moves a source past one that is clearly worse.
 *
 * @example
 * ```ts
 * const suggestion = suggestOrder(sources, checks.healthById);
 * if (suggestion) onReorder(suggestion.ids);
 * ```
 */
export function suggestOrder(sources: ReadonlyArray<Source>, healthById: Readonly<Record<string, SourceHealthSnapshot>>): OrderSuggestion | null {
	const ordered = [...sources].sort((a, b) => a.priority - b.priority);
	const judged = (source: Source): boolean => isAsked(source) && !source.pinned && (healthById[source.id]?.checkCount ?? 0) >= SUGGEST_MIN_CHECKS;
	const slots = ordered.flatMap((source, index) => (judged(source) ? [index] : []));
	if (slots.length < 2) return null;

	const before = slots.map((index) => ordered[index] as Source);
	const rank = (source: Source): [number, number] => {
		const health = healthById[source.id];
		return [reliability(health?.answeredPct ?? 0), speed(health?.medianMs ?? null)];
	};
	const after = before
		.map((source, place) => ({ source, place, rank: rank(source) }))
		.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.place - b.place)
		.map((one) => one.source);

	const first = after.findIndex((source, place) => source.id !== before[place]?.id);
	if (first < 0) return null;
	const lead = after[first] as Source;
	const behind = before[first] as Source;

	const next = [...ordered];
	slots.forEach((index, place) => {
		next[index] = after[place] as Source;
	});
	return {
		ids: next.map((source) => source.id),
		lead: sideOf(lead, healthById[lead.id] as SourceHealthSnapshot),
		behind: sideOf(behind, healthById[behind.id] as SourceHealthSnapshot),
		moved: after.filter((source, place) => source.id !== before[place]?.id).length,
	};
}
