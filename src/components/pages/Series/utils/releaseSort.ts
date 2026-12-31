import type { Release } from "./releases.ts";

/** The orders of the release picker. *Best* is the one it comes in. */
export const RELEASE_SORTS = ["best", "seeders", "date", "size"] as const;
export type ReleaseSort = (typeof RELEASE_SORTS)[number];

const LAST = Number.POSITIVE_INFINITY;

/** Lower goes first. What a source does not say goes last. */
const WEIGHT: Record<Exclude<ReleaseSort, "best">, (release: Release) => number> = {
	seeders: ({ hit }) => -(hit.seeders ?? -1),
	date: ({ hit }) => (hit.publishedUnix === null ? LAST : -hit.publishedUnix),
	size: ({ hit }) => hit.sizeBytes ?? LAST,
};

/**
 * The releases in another order: the most shared, the newest or the lightest first. Among equals the better one goes first.
 *
 * @example
 * ```ts
 * sortReleases(releases, "size");
 * ```
 */
export function sortReleases(releases: ReadonlyArray<Release>, sort: ReleaseSort): ReadonlyArray<Release> {
	if (sort === "best") return releases;
	const weigh = WEIGHT[sort];
	return [...releases].sort((a, b) => {
		const [first, second] = [weigh(a), weigh(b)];
		return first === second ? 0 : first - second;
	});
}
