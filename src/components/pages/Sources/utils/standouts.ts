import { addsNothing, sourceTone } from "./index.ts";

import type { FailReason, HealthCheck, Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

/** A source worth naming in the hero, and why. */
export type Standout = {
	kind: "fastest" | "mostFound" | "addsNothing" | "first";
	source: Source;
	/** Its typical answer. */
	medianMs: number | null;
	/** Share of its checks it answered, 0 to 1; `null` before its first check. */
	answered: number | null;
	/** Others that add nothing either. */
	more: number;
};

/**
 * The sources that stand out: the fastest, the one that found the most of the user's downloads, and one that adds nothing new. At most
 * three, whatever is installed.
 *
 * With `fill`, the first source in the user's order takes a free place, so the list is not down to one line before anything is
 * downloaded. With a single source on it would only name that one again, so then it stays out.
 *
 * @example
 * ```ts
 * standoutsOf(sources, healthById, { fill: true }).map(({ kind, source }) => `${kind}: ${source.name}`); // ["fastest: Nyaa", "first: Jackett"]
 * ```
 */
export function standoutsOf(
	sources: ReadonlyArray<Source>,
	healthById: Readonly<Record<string, SourceHealthSnapshot>>,
	{ fill = false }: { fill?: boolean } = {},
): Array<Standout> {
	const enabled = sources.filter((source) => source.enabled);
	const speed = (source: Source): number | null => healthById[source.id]?.medianMs ?? null;
	const found: Array<Standout> = [];

	function add(kind: Standout["kind"], source: Source | undefined, more: number = 0): void {
		if (!source) return;
		const health = healthById[source.id];
		const answered = health?.checkCount ? (health.answeredPct ?? 0) / 100 : null;
		found.push({ kind, source, more, answered, medianMs: speed(source) });
	}

	add("fastest", enabled.filter((source) => sourceTone(source) !== "failing" && speed(source) !== null).sort((a, b) => (speed(a) ?? 0) - (speed(b) ?? 0))[0]);
	add("mostFound", sources.filter((source) => source.foundCount > 0).sort((a, b) => b.foundCount - a.foundCount)[0]);
	const idle = sources.filter(addsNothing).sort((a, b) => b.searchesCompared - a.searchesCompared);
	add("addsNothing", idle[0], idle.length - 1);
	if (fill && found.length > 0 && found.length < 3 && enabled.length > 1) add("first", [...enabled].sort((a, b) => a.priority - b.priority)[0]);
	return found;
}

/** A source that needs a look, and what the stored checks say about it. */
export type TroubleItem = {
	source: Source;
	tone: "failing" | "slow";
	/** How many of the newest checks in a row got no answer. */
	missed: number;
	/** When that run of misses began, in Unix seconds; `null` when the backend sent no checks. */
	since: number | null;
	/** The raw text of the newest failure (shown on hover) and its kind (the plain words on the line). */
	error: string | null;
	reason: FailReason | null;
	medianMs: number | null;
};

/** What the hero's left column has to say beyond its sentence. */
export type Attention =
	| { kind: "unchecked" }
	| {
			kind: "trouble";
			items: Array<TroubleItem>;
			more: number;
			/** Every source that needs a look, shown or counted. */
			ids: Array<string>;
			/** The ones among them that do not answer at all: the only ones worth resting in one go. */
			failingIds: Array<string>;
	  };

/** Rows shown at most, so the left side stays about as tall as the board; the rest are counted, and the *Needs a look* chip in the list holds them all. */
const MAX_ITEMS = 2;

/** The run of misses at the newest end of the stored checks. */
function missedRun(checks: ReadonlyArray<HealthCheck>): { missed: number; since: number | null } {
	let missed = 0;
	for (let index = checks.length - 1; index >= 0 && checks[index]?.ok === false; index--) missed++;
	return { missed, since: missed > 0 ? (checks[checks.length - missed]?.at ?? null) : null };
}

/** The same from the bar heights alone, for a backend that sends no checks. */
function missedFromHistory(history: ReadonlyArray<number>, count: number): number {
	let missed = 0;
	for (let index = history.length - 1; index >= history.length - count && history[index] === 0; index--) missed++;
	return missed;
}

/**
 * Picks what the hero should point at: nothing checked yet, or the switched-on sources that fail or are slow, failing ones first.
 * `null` when all is well, and the hero says what Enten ships instead.
 *
 * @example
 * ```ts
 * const attention = attentionFor(sources, checks.healthById);
 * ```
 */
export function attentionFor(sources: ReadonlyArray<Source>, healthById: Readonly<Record<string, SourceHealthSnapshot>>): Attention | null {
	const enabled = sources.filter((source) => source.enabled);
	if (enabled.length === 0) return null;
	if (enabled.every((source) => (healthById[source.id]?.checkCount ?? 0) === 0)) return { kind: "unchecked" };
	const items = enabled
		.filter((source) => sourceTone(source) === "failing" || sourceTone(source) === "slow")
		.map((source): TroubleItem => {
			const health = healthById[source.id];
			const run = health?.checks ? missedRun(health.checks) : { missed: missedFromHistory(health?.history ?? [], health?.checkCount ?? 0), since: null };
			return {
				source,
				tone: source.health === "failing" ? "failing" : "slow",
				...run,
				error: health?.lastError?.trim() || null,
				reason: health?.lastReason ?? null,
				medianMs: health?.medianMs ?? null,
			};
		})
		.sort((a, b) => (a.tone === b.tone ? a.source.priority - b.source.priority : a.tone === "failing" ? -1 : 1));
	if (items.length === 0) return null;
	return {
		kind: "trouble",
		items: items.slice(0, MAX_ITEMS),
		more: Math.max(0, items.length - MAX_ITEMS),
		ids: items.map((item) => item.source.id),
		failingIds: items.filter((item) => item.tone === "failing").map((item) => item.source.id),
	};
}
