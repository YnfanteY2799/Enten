import type { SeriesPageModel } from "./useSeriesPage.ts";

/** The groups that have brought out this series, the most common first: of the files here, and of what the sources list. */
export function groupsOf({ units, volumes, seriesReleases, allReleases }: SeriesPageModel): Array<string> {
	const counts = new Map<string, { name: string; count: number }>();
	const names = [
		...[...units, ...volumes].map(({ file }) => file?.group),
		...new Map([...seriesReleases, ...allReleases].map(({ key, parsed }) => [key, parsed.group])).values(),
	];
	for (const name of names) {
		if (!name) continue;
		const key = name.toLowerCase();
		const one = counts.get(key) ?? { name, count: 0 };
		counts.set(key, { ...one, count: one.count + 1 });
	}
	return [...counts.values()].sort((a, b) => b.count - a.count).map(({ name }) => name);
}
