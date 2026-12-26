import { addsNothing, sourceTone } from "./index.ts";

import type { Source, SourceHealthSnapshot } from "@/api/Sources/index.ts";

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
