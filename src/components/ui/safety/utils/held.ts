import type { IntlState } from "@/utils/i18n/types.ts";

/** The codes that have words of their own as `safety.held.*`, and the ones that share them. */
const WORDS: Readonly<Record<string, string>> = {
	program: "program",
	dangerous_extension: "dangerous_extension",
	type_mismatch: "type_mismatch",
	archive_program: "archive_program",
	archive_nested: "archive_nested",
	archive_password: "archive_password",
	archive_lies: "archive_lies",
	archive_unread: "archive_unread",
	known_bad: "known_bad",
	user: "user",
	file_missing: "gone",
	read_error: "gone",
	defender_threat: "threat",
	file_quarantined_by_defender: "threat",
	antivirus_threat: "threat",
	no_os_scanner: "unscanned",
	defender_missing: "unscanned",
	defender_exec_failed: "unscanned",
	defender_timeout: "unscanned",
	defender_unavailable: "unscanned",
	clamav_exec_failed: "unscanned",
	clamav_timeout: "unscanned",
	clamav_unavailable: "unscanned",
	macos_quarantine_only: "unscanned",
};

/**
 * Why something was held back, in words without a full stop. A code nobody wrote words for says only that it did not pass.
 *
 * @example
 * ```ts
 * heldWhy("archive_program", t); // "There is a program in it"
 * ```
 */
export function heldWhy(code: string, t: IntlState["t"]): string {
	return t(`safety.held.${WORDS[code] ?? "other"}`);
}

/**
 * The parts of `safety: reason: file`, as `scan_files` in `safety/mod.rs` writes it. The file is `null` when it is about the whole download.
 *
 * @example
 * ```ts
 * heldParts("safety: archive_program: Vol 1.cbz/setup.exe"); // { code: "archive_program", file: "Vol 1.cbz/setup.exe" }
 * ```
 */
export function heldParts(error: string): { code: string; file: string | null } {
	const [, code = "other", file = null] = /^safety:\s*([a-z_]+)(?::\s*(.+))?$/s.exec(error) ?? [];
	return { code, file };
}
