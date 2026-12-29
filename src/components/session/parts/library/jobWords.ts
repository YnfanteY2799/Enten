import { formatSizeBytes } from "@/utils/functions/helpers.ts";

import type { LibraryJob } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

type Words = Pick<IntlState, "t" | "intl">;

/** Why a job ended that has words of its own. */
const ENDS: ReadonlySet<string> = new Set(["disk_full", "folder_offline"]);

/** "3 changed, 2 need a series and 4 stay as they were". Empty when there is nothing to say. */
function news({ found }: LibraryJob, { t, intl }: Words): string {
	if (!found) return "";
	const parts = [
		found.moved > 0 && t("library.rebuild.moved", { count: found.moved }),
		found.unsorted > 0 && t("library.rebuild.unsorted", { count: found.unsorted }),
		found.kept > 0 && t("library.rebuild.kept", { count: found.kept }),
	].filter((part) => part !== false);
	return parts.length > 0 ? `${intl.formatList(parts, { type: "conjunction" })}.` : "";
}

function tidyTitle({ state, mode, done }: LibraryJob, { t }: Words): string {
	if (state === "running") return t("library.tidy.running", { mode });
	return state === "done" ? t("library.tidy.done", { count: done }) : t(`library.tidy.${state}`);
}

function addTitle({ state, mode, done }: LibraryJob, { t }: Words): string {
	if (state === "running") return t("library.adding.running", { mode });
	return state === "done" ? t("library.adding.done", { count: done }) : t(`library.adding.${state}`);
}

/** What a job calls what it does. */
const NAMES = { move: "library.job", tidy: "library.tidy", rebuild: "library.rebuild", add: "library.adding" } as const;

/** The line in bold: what it is doing, or how it ended. */
export function jobTitle(job: LibraryJob, words: Words): string {
	const { kind, state, mode, done, leftCount, found } = job;
	const { t } = words;
	if (kind === "tidy") return tidyTitle(job, words);
	if (kind === "add") return addTitle(job, words);
	if (kind === "rebuild") {
		if (state === "running") return t("library.rebuild.running", { mode });
		if (state === "done") {
			if (!found) return t("library.rebuild.over");
			return t(leftCount === 0 && found.files > 0 ? "library.rebuild.same" : "library.rebuild.done", { files: found.files, series: found.series });
		}
		return t(state === "failed" ? "library.rebuild.failed" : "library.rebuild.stopped");
	}
	if (state === "running") return t("library.job.move", { mode });
	return state === "done" ? t("library.job.done", { count: done }) : t(`library.job.${state}`);
}

/** The line under it. */
export function jobDetail(job: LibraryJob, words: Words): string {
	const { kind, state, done, total, bytes, totalBytes, left, leftCount } = job;
	const { t } = words;
	const rebuild = kind === "rebuild";
	const own = NAMES[kind];
	if (state === "running") {
		if (total === 0) return t(`${own}.looking`);
		return rebuild || kind === "tidy"
			? t("library.rebuild.count", { done, total })
			: t("library.job.count", { done, total, size: formatSizeBytes(bytes), whole: formatSizeBytes(totalBytes) });
	}
	if (state === "done") return rebuild ? news(job, words) : t(`${own}.left`, { count: leftCount });
	const why = state === "failed" ? left[left.length - 1] : undefined;
	const said = why && (ENDS.has(why.reason) ? t(`library.job.end.${why.reason}`) : t("library.job.end.other", { why: why.reason }));
	const rest = rebuild ? t("library.rebuild.asBefore") : total > 0 && t(`${own}.rest`, { done, total });
	return [said, rest].filter(Boolean).join(" ");
}

/** How much of it is done, from 0 to 1. */
export function jobPart({ kind, done, total, bytes, totalBytes }: LibraryJob): number {
	const [at, whole] = kind === "move" || kind === "add" ? [bytes, totalBytes] : [done, total];
	return whole > 0 ? Math.min(1, at / whole) : 0;
}
