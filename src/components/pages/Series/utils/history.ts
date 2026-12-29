import { unitName } from "@/components/pages/Library/utils/words.ts";

import type { SeenAt, SeriesHistory } from "@/api/Library/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** What was done on one day. */
export type HistoryDay = { key: string; at: number; marked: boolean; seen: ReadonlyArray<SeenAt> };
/** One time through the series. `time`: 1 for the first. */
export type HistoryRun = { time: number; startedAt: number | null; finishedAt: number | null; going: boolean; days: ReadonlyArray<HistoryDay> };

function dayOf(at: number): string {
	return new Date(at).toDateString();
}

/** By time through the series and then by day, the newest first. */
export function historyRuns({ rewatches, seen }: SeriesHistory): ReadonlyArray<HistoryRun> {
	const runs = [{ startedAt: null, finishedAt: null }, ...rewatches].map((run, index) => ({
		...run,
		time: index + 1,
		going: index > 0 && run.finishedAt === null,
		days: new Map<string, { at: number; marked: boolean; seen: Array<SeenAt> }>(),
	}));
	for (const one of seen) {
		const run = runs[rewatches.filter(({ startedAt }) => startedAt <= one.at).length];
		if (!run) continue;
		const key = `${dayOf(one.at)}${one.marked ? " marked" : ""}`;
		const day = run.days.get(key) ?? { at: one.at, marked: one.marked, seen: [] };
		day.seen.push(one);
		run.days.set(key, day);
	}
	return runs
		.map((run) => ({ ...run, days: [...run.days].map(([key, day]) => ({ key, ...day })) }))
		.filter(({ days, time }) => days.length > 0 || time > 1)
		.reverse();
}

/** "E1–E5, E7": what follows on another is said once. */
export function seenText(seen: ReadonlyArray<SeenAt>, t: IntlState["t"]): string {
	const sorted = [...seen].sort((a, b) => a.kind.localeCompare(b.kind) || a.number - b.number);
	const ranges: Array<[SeenAt, SeenAt]> = [];
	for (const one of sorted) {
		const last = ranges[ranges.length - 1];
		if (last && last[1].kind === one.kind && one.number - last[1].number <= 1) last[1] = one;
		else ranges.push([one, one]);
	}
	return ranges.map(([from, to]) => (from.number === to.number ? unitName(from, t) : `${unitName(from, t)}–${unitName(to, t)}`)).join(", ");
}
