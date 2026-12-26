import type { Source, TrySearchResult } from "@/api/Sources/index.ts";

/** One source asked for the title; `result` is `null` until it answers. */
export type AskedRow = {
	source: Source;
	result: TrySearchResult | null;
	/** How many of its releases no other source listed. */
	onlyHere: number;
};

export type AskSummary = {
	asked: number;
	/** Sources that found it. */
	found: number;
	/** The one with the most releases, when more than one found it. */
	most: Source | null;
	/** The one with the most releases nobody else has, when more than one found it. */
	alone: { source: Source; count: number } | null;
};

/** Asked at the same time at most, like the checks (`MAX_PARALLEL_CHECKS`): the sources share one connection. */
const PARALLEL = 6;

/** How many of each source's releases no other source listed. Two are the same release when they share an infohash or a bare name. */
export function onlyHereCounts(results: Readonly<Record<string, TrySearchResult>>): Record<string, number> {
	const listedBy = new Map<string, Set<string>>();
	for (const [sourceId, result] of Object.entries(results)) {
		for (const id of result.releases.flat()) listedBy.set(id, (listedBy.get(id) ?? new Set()).add(sourceId));
	}
	return Object.fromEntries(
		Object.entries(results).map(([sourceId, result]) => [sourceId, result.releases.filter((ids) => ids.every((id) => listedBy.get(id)?.size === 1)).length]),
	);
}

/**
 * The rows to show: in Search's order while answers still come in, so nothing jumps under the pointer; once all are in, the ones that found
 * the most first, then those with nothing, then those that did not answer.
 *
 * @example
 * ```ts
 * const rows = askedRows(asked, results, running);
 * ```
 */
export function askedRows(asked: ReadonlyArray<Source>, results: Readonly<Record<string, TrySearchResult>>, running: boolean): Array<AskedRow> {
	const onlyHere = onlyHereCounts(results);
	const rows = asked.map((source): AskedRow => ({ source, result: results[source.id] ?? null, onlyHere: onlyHere[source.id] ?? 0 }));
	if (running) return rows;
	const weight = ({ result }: AskedRow): number => (result?.ok ? result.total : -1);
	return rows.sort((a, b) => weight(b) - weight(a) || a.source.priority - b.source.priority);
}

export function askSummary(rows: ReadonlyArray<AskedRow>): AskSummary {
	const found = rows.filter((row) => row.result?.ok && row.result.total > 0);
	const several = found.length > 1;
	const [first, second] = [...found].sort((a, b) => (b.result?.total ?? 0) - (a.result?.total ?? 0));
	const alone = [...found].sort((a, b) => b.onlyHere - a.onlyHere)[0];
	return {
		asked: rows.length,
		found: found.length,
		// A tie has no winner to name.
		most: several && first && first.result?.total !== second?.result?.total ? first.source : null,
		alone: several && alone && alone.onlyHere > 0 ? { source: alone.source, count: alone.onlyHere } : null,
	};
}

/** Runs `work` on every item, a few at a time. */
export async function inTurns<T>(items: ReadonlyArray<T>, work: (item: T) => Promise<void>): Promise<void> {
	const queue = [...items];
	async function next(): Promise<void> {
		for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
	}
	await Promise.all(Array.from({ length: PARALLEL }, next));
}
