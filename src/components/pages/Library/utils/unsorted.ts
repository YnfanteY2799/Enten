import type { UnsortedFile } from "@/api/Library/index.ts";
import type { SeriesCandidate } from "@/api/Search/index.ts";

export type UnsortedGroup = {
	key: string;
	/** What the files call the series, and what a new search starts from. */
	title: string;
	season: number | null;
	files: Array<UnsortedFile>;
	candidates: Array<SeriesCandidate>;
};

/** Files with the same name and season belong together: one pick is for all of them. */
export function groupUnsorted(files: ReadonlyArray<UnsortedFile>): Array<UnsortedGroup> {
	const groups = new Map<string, UnsortedGroup>();
	for (const entry of files) {
		const title = entry.parsed.title.trim() || entry.file.name;
		const season = entry.parsed.season ?? null;
		const key = `${title.toLowerCase()}|${season ?? ""}`;
		const group = groups.get(key);
		if (!group) groups.set(key, { key, title, season, files: [entry], candidates: entry.candidates });
		else {
			group.files.push(entry);
			if (group.candidates.length === 0) group.candidates = entry.candidates;
		}
	}
	return [...groups.values()].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
}
