import { covers, isPack, type Release } from "./releases.ts";

import type { Unit } from "@/api/Library/index.ts";

/** The last time something about it was new: it came out, or its file came to this computer. In Unix ms. */
export type Fresh = { at: number; how: "out" | "came" };
export type FreshMap = ReadonlyMap<number, Fresh>;

/**
 * When each episode or chapter was last news. Nobody says when a chapter came out, so for those it is the first release that a source lists. One that
 * is not out yet is not in it, and neither is one that nothing is known of.
 *
 * @example
 * ```ts
 * freshOf(units, releases, false).get(unit.id); // { at: 1798675200000, how: "came" }
 * ```
 */
export function freshOf(units: ReadonlyArray<Unit>, releases: ReadonlyArray<Release>, alone: boolean): FreshMap {
	const now = Date.now();
	const singles = releases.filter((release) => release.hit.publishedUnix !== null && !isPack(release));
	const fresh = new Map<number, Fresh>();
	for (const unit of units) {
		if (unit.state === "upcoming") continue;
		const listed = unit.airedAt === null ? singles.filter((release) => covers(release, unit, alone)).map(({ hit }) => (hit.publishedUnix ?? 0) * 1000) : [];
		const out = unit.airedAt ?? (listed.length > 0 ? Math.min(...listed) : 0);
		const came = unit.file && !unit.file.missing ? (unit.file.addedAt ?? 0) : 0;
		const at = Math.max(out <= now ? out : 0, came);
		if (at > 0) fresh.set(unit.id, { at, how: came === at ? "came" : "out" });
	}
	return fresh;
}

const dayOf = (at: number): number => new Date(at).setHours(0, 0, 0, 0);

/**
 * In the order of their news. Those of one day go by number, so a season that came at once stays in order. What has no date goes last, and
 * after it what is not out yet, whichever way it is sorted.
 *
 * @example
 * ```ts
 * byFresh(units, fresh, true); // the newest first
 * ```
 */
export function byFresh(units: ReadonlyArray<Unit>, fresh: FreshMap, newest: boolean): Array<Unit> {
	const way = newest ? -1 : 1;
	const rank = ({ id, state }: Unit): number => (fresh.has(id) ? 0 : state === "upcoming" ? 2 : 1);
	const day = new Map([...fresh].map(([id, { at }]) => [id, dayOf(at)]));
	return [...units].sort((a, b) => {
		const [first, second] = [rank(a), rank(b)];
		if (first !== second) return first - second;
		// The next one to come out is the first of those.
		if (first === 2) return a.number - b.number;
		return way * ((day.get(a.id) ?? 0) - (day.get(b.id) ?? 0) || a.number - b.number);
	});
}
