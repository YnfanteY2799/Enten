import { hashOf } from "@/components/pages/Home/utils/useOnDisk.ts";
import { isPack } from "./releases.ts";

import type { LibraryFile, SeriesDetail, Unit } from "@/api/Library/index.ts";
import type { Release } from "./releases.ts";

/** A source writes "1.7 GiB", so its size can be this far off. */
const SIZE_SLACK = 0.03;

const bareName = (name: string): string =>
	name
		.replace(/\.(?:mkv|mp4|avi|webm|cbz|cbr|zip|pdf|epub)$/i, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "");

const lines = (resolution: string | null | undefined): string => resolution?.replace(/\D/g, "") ?? "";

/** How far a release's size is from the file's, or `null` when it cannot be that file. For files whose torrent is not known any more. */
function distance({ hit, parsed }: Release, file: LibraryFile): number | null {
	if (bareName(hit.title) === bareName(file.name)) return 0;
	const off = hit.sizeBytes === null || file.bytes === 0 ? Number.POSITIVE_INFINITY : Math.abs(hit.sizeBytes - file.bytes) / file.bytes;
	const group = file.group !== null && parsed.group?.toLowerCase() === file.group.toLowerCase();
	return group && lines(parsed.resolution) === lines(file.resolution) && off <= SIZE_SLACK ? off : null;
}

/**
 * Which of these releases are already here, by release key: the ones whose torrent brought one of `files`. A file that was put there by hand is
 * told by its name, or by its group, quality and size; then only the nearest release is it.
 *
 * @example
 * ```ts
 * const mine = ownedOf(releases, unit.file ? [unit.file] : []);
 * mine.get(release.key); // the file, or undefined
 * ```
 */
export function ownedOf(releases: ReadonlyArray<Release>, files: ReadonlyArray<LibraryFile>): ReadonlyMap<string, LibraryFile> {
	const found = new Map<string, LibraryFile>();
	const here = files.filter((file) => !file.missing);
	const told = new Set<number>();
	for (const release of releases) {
		const hash = hashOf(release.hit);
		const file = hash === null ? undefined : here.find(({ infohash }) => infohash?.toLowerCase() === hash);
		if (!file) continue;
		found.set(release.key, file);
		told.add(file.id);
	}
	for (const file of here) {
		if (told.has(file.id)) continue;
		let best: { key: string; off: number } | null = null;
		for (const release of releases) {
			// Two known torrents that differ are two releases.
			if (isPack(release) || found.has(release.key) || (file.infohash !== null && hashOf(release.hit) !== null)) continue;
			const off = distance(release, file);
			if (off !== null && (best === null || off < best.off)) best = { key: release.key, off };
		}
		if (best) found.set(best.key, file);
	}
	return found;
}

/** The episode, chapter or volume a file is. */
export function unitOf({ units }: Pick<SeriesDetail, "units">, file: LibraryFile): Unit | null {
	return units.find((unit) => unit.file?.id === file.id) ?? null;
}
