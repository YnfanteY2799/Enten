import { dayOf, momentOf } from "@/components/pages/Library/utils/days.ts";

import type { LibraryChange, LibraryItem, ListStatus } from "@/api/Library/index.ts";

/** What *Edit progress* has in its fields. The dates are days, as a date field writes them. `status`: `null` while it is not in the library. */
export type ProgressDraft = { status: ListStatus | null; done: number; score: number | null; started: string; finished: string };

/** How long the series is, and whether all of it is out: only then the last one finishes it. */
export type Length = { total: number | null; ended: boolean };

export function draftOf(item: LibraryItem | null, done: number): ProgressDraft {
	return {
		done,
		status: item?.status ?? null,
		score: item?.score ?? null,
		started: dayOf(item?.startedAt ?? null),
		finished: dayOf(item?.completedAt ?? null),
	};
}

/**
 * The draft with another count, and what follows from it by itself. The same rules as `library/progress.rs`, so the window shows what will be saved.
 *
 * @example
 * ```ts
 * withCount(draft, 13, { total: 13, ended: true }); // status "completed", finished today
 * ```
 */
export function withCount(draft: ProgressDraft, done: number, { total, ended }: Length): ProgressDraft {
	const today = dayOf(Date.now());
	const next = { ...draft, done };
	if (done > draft.done) {
		if (next.status === null || next.status === "planning") next.status = "current";
		next.started ||= today;
		if (ended && total !== null && done >= total && next.status === "current") {
			next.status = "completed";
			next.finished ||= today;
		}
	} else if (done < draft.done && next.status === "completed") {
		next.status = "current";
		next.finished = "";
	}
	return next;
}

/** The draft on another shelf. *Finished* is all of it. */
export function withStatus(draft: ProgressDraft, status: ListStatus, { total }: Length): ProgressDraft {
	const today = dayOf(Date.now());
	const next = { ...draft, status };
	if (status === "completed") {
		next.done = Math.max(draft.done, total ?? 0);
		next.finished ||= today;
	}
	if (status === "current" || status === "repeating" || next.done > draft.done) next.started ||= today;
	return next;
}

/** Why the dates cannot be saved. */
export function wrongDates({ started, finished }: ProgressDraft): "backwards" | "future" | null {
	const today = dayOf(Date.now());
	if (started > today || finished > today) return "future";
	return started !== "" && finished !== "" && finished < started ? "backwards" : null;
}

/** What to send for a draft. The moment of a day that did not change stays. */
export function changeOf(draft: ProgressDraft, item: LibraryItem | null): Required<Pick<LibraryChange, "status" | "score" | "startedAt" | "completedAt">> {
	const startedAt = draft.started === dayOf(item?.startedAt ?? null) ? (item?.startedAt ?? null) : momentOf(draft.started);
	const finished = draft.finished === dayOf(item?.completedAt ?? null) ? (item?.completedAt ?? null) : momentOf(draft.finished);
	return {
		startedAt,
		status: draft.status ?? "current",
		score: draft.score,
		// Finished on the day it was started: not earlier than the hour it was started.
		completedAt: finished !== null && startedAt !== null ? Math.max(finished, startedAt) : finished,
	};
}
