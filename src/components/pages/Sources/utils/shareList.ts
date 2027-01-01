import { languagePill, SOURCE_TYPE_LABEL } from "./index.ts";

import type { ExportedSources, ImportRead } from "@/api/Sources/index.ts";

export type SharedSource = ExportedSources["sources"][number];
export type SharedRepo = ExportedSources["repos"][number];

/** The name the list is saved under, and the one Import asks for. */
export const SHARE_FILE = "enten-sources.json";
/** A list bigger than this is not one: `drop_file` refuses a larger `.json` too. */
export const SHARE_FILE_MAX = 4 * 1024 * 1024;

/**
 * What importing a listed source takes: nothing (`feed`), an install from a repository already added (`install`), that
 * repository first (`repo`), a later Enten (`wasm`), its own file (`file`), or it is installed already (`here`).
 */
export type ImportStatus = "feed" | "install" | "repo" | "wasm" | "file" | "here";

export type ImportRow = { source: SharedSource; status: ImportStatus };

/** What `sources_import_read` left where the key was: the other computer asks for it again. */
const KEY_PLACEHOLDER = "{apikey}";

export function isRemote(url: string | null): url is string {
	return url !== null && /^https?:\/\//i.test(url);
}

function isFeed(source: SharedSource): boolean {
	return (source.type === "rss" || source.type === "torznab") && Boolean(source.url);
}

export function needsKey(source: SharedSource): boolean {
	return source.url?.includes(KEY_PLACEHOLDER) ?? false;
}

/** The other computer cannot get this source from the list alone: neither an address nor a repository leads to it. */
export function staysHere(source: SharedSource): boolean {
	return !isFeed(source) && !isRemote(source.repo);
}

/** `RSS · EN`, for the quiet line of a row. */
export function sourceFacts(source: SharedSource): string {
	const type = SOURCE_TYPE_LABEL[source.type as keyof typeof SOURCE_TYPE_LABEL] ?? source.type.toUpperCase();
	return [type, languagePill(source.lang)].filter(Boolean).join(" · ");
}

export type ShareGroup<T> = { mode: "anime" | "manga" | "both"; rows: Array<T> };

/** The rows under Anime, Manga, and both, each in the list's own order. Empty groups are left out. */
export function byMode<T>(rows: ReadonlyArray<T>, sourceOf: (row: T) => SharedSource): Array<ShareGroup<T>> {
	const groups: Array<ShareGroup<T>> = [
		{ mode: "anime", rows: [] },
		{ mode: "manga", rows: [] },
		{ mode: "both", rows: [] },
	];
	const rowsOf = new Map(groups.map((group) => [group.mode, group.rows]));
	for (const row of [...rows].sort((a, b) => sourceOf(a).order - sourceOf(b).order)) {
		const { mode } = sourceOf(row);
		rowsOf.get(mode === "anime" || mode === "manga" ? mode : "both")?.push(row);
	}
	return groups.filter((group) => group.rows.length > 0);
}

/** `leftOut` key of a repository, so it never meets a source's id. */
export function repoKey(url: string): string {
	return `repo:${url}`;
}

/**
 * The list to hand over: what the user left ticked, and nothing about this computer.
 *
 * Why the repository check: a repository added from a folder has that folder's path as its address, and a path says who
 * and where the user is (`sources-page.md` §8 keeps paths out of the file). Its sources go without it.
 *
 * @example
 * ```ts
 * const text = JSON.stringify(shareable(data, new Set(["nyaa"])), null, 2);
 * ```
 */
export function shareable(data: ExportedSources, leftOut: ReadonlySet<string>): ExportedSources {
	return {
		...data,
		repos: data.repos.filter((repo) => isRemote(repo.url) && !leftOut.has(repoKey(repo.url))),
		sources: data.sources.filter((source) => !leftOut.has(source.id)).map((source) => (isRemote(source.repo) ? source : { ...source, repo: null })),
	};
}

/** Each listed source with what importing it takes. `added`: the addresses of the repositories on this computer. */
export function importRows(read: ImportRead, added: ReadonlySet<string>): Array<ImportRow> {
	const here = new Set(read.sources.filter((row) => row.alreadyHere).map((row) => row.id));
	return read.data.sources.map((source) => {
		if (here.has(source.id)) return { source, status: "here" };
		if (isFeed(source)) return { source, status: "feed" };
		if (source.type === "wasm") return { source, status: "wasm" };
		if (!isRemote(source.repo)) return { source, status: "file" };
		return { source, status: added.has(source.repo) ? "install" : "repo" };
	});
}

/** Whether a row can be ticked: what is already here counts only when the list replaces yours. */
export function canPick(row: ImportRow, replace: boolean): boolean {
	return row.status === "feed" || row.status === "install" || (row.status === "here" && replace);
}

/** The repositories the list needs or names that are not on this computer yet. */
export function newRepos(read: ImportRead, added: ReadonlySet<string>): Array<Pick<SharedRepo, "url" | "name">> {
	const wanted = new Map<string, string>();
	for (const repo of read.data.repos) wanted.set(repo.url, repo.name);
	for (const { repo } of read.data.sources) if (isRemote(repo) && !wanted.has(repo)) wanted.set(repo, repo);
	return [...wanted].filter(([url]) => isRemote(url) && !added.has(url)).map(([url, name]) => ({ url, name: name || url }));
}

/** Yours that *Replace my list* removes: neither they nor the same feed under another id are among the picked ones. */
export function removedByReplace(mine: ReadonlyArray<SharedSource>, picked: ReadonlyArray<SharedSource>): Array<SharedSource> {
	const feedOf = (source: SharedSource): string => `${source.type} ${source.url ?? ""}`;
	const ids = new Set(picked.map((source) => source.id));
	const feeds = new Set(picked.filter(isFeed).map(feedOf));
	return mine.filter((source) => !ids.has(source.id) && !(isFeed(source) && feeds.has(feedOf(source))));
}

/** All of `ids` ticked, some, or none. */
export function groupState(ids: ReadonlyArray<string>, isOn: (id: string) => boolean): "all" | "some" | "none" {
	const on = ids.filter(isOn).length;
	return on === 0 ? "none" : on === ids.length ? "all" : "some";
}
