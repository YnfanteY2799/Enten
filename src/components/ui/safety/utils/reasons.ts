import type { SafetyReport } from "@/api/Safety/index.ts";

/** One thing the Safety check says, with the files it says it of. */
export type Reason = { key: string; files: ReadonlyArray<string> };

/** The codes of `safety/policy.rs` that have words of their own. */
const KNOWN: ReadonlySet<string> = new Set([
	"dangerous_extension",
	"double_extension",
	"suspicious_name",
	"archive_alongside_video",
	"archive_only",
	"type_mismatch",
	"size_heuristic",
	"remake_auto_download",
	"hidden_signs",
	"windows_name",
	"held_before",
]);

/** The end of the `search.get.why.*` key of a code. One that nobody wrote words for is `other`. */
export function reasonKey(code: string): string {
	return KNOWN.has(code) ? code : "other";
}

/** The name at the end of a path inside a torrent. */
function nameOf(path: string): string {
	return path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
}

/**
 * What a report found, each thing once, as the end of a `search.get.why.*` key. A code nobody wrote words for is `other`: the user never
 * reads a code.
 *
 * @example
 * ```ts
 * reasonsOf(report); // [{ key: "size_heuristic", files: ["Show - 01 [1080p].mkv"] }]
 * ```
 */
export function reasonsOf({ files, warnings }: SafetyReport): Array<Reason> {
	const found = new Map<string, Array<string>>();
	const put = (code: string, name: string | null): void => {
		const key = reasonKey(code);
		const names = found.get(key) ?? [];
		if (name !== null) names.push(name);
		found.set(key, names);
	};
	for (const { decision, reason, path } of files) if (reason !== null && decision !== "allow") put(reason, nameOf(path));
	// A warning about a file is on that file already. What is left is about the whole release.
	const told = new Set(files.map(({ reason }) => reason));
	for (const warning of warnings) if (!told.has(warning)) put(warning, null);
	return [...found].map(([key, names]) => ({ key, files: names }));
}
