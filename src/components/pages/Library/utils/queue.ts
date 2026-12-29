import type { Queued } from "@/api/Library/index.ts";

/** How many minutes of it are left to watch, of the ones that are here and whose length is known. */
export function minutesOf(queue: ReadonlyArray<Queued>): number {
	return Math.round(queue.reduce((sum, { fileId, durationS, fraction }) => sum + (fileId === null ? 0 : (durationS ?? 0) * (1 - fraction)), 0) / 60);
}
