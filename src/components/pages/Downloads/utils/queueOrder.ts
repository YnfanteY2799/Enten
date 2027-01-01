import { canPause, canResume, isHeld, liveState, progressOf, type QueueRow } from "./index.ts";

import type { Torrent, TorrentState, TorrentStats } from "@/api/Torrents/index.ts";

/** What a row is called: `Dandadan` + `E19`. `unit` is null when the release name has no episode or chapter in it. */
export type ReleaseName = { series: string; unit: string | null };

/** `Dandadan · E19`, or the raw torrent name until it is read. */
export function fullTitle(name: ReleaseName | undefined, rawName: string): string {
	if (!name) return rawName;
	return name.unit === null ? name.series : `${name.series} · ${name.unit}`;
}

export type QueueSection = {
	key: string;
	/** Series the rows belong to, or `null` for rows on their own. */
	series: string | null;
	rows: Array<Torrent>;
};

/** `error` the engine leaves on a queued torrent that has a slot but no room on the disk. */
const WAITING_SPACE = "waiting_space";

const STATE_RANK: Record<TorrentState, number> = {
	downloading: 0,
	metadata: 0,
	scanning: 0,
	queued: 1,
	paused: 2,
	error: 3,
	seeding: 4,
	completed: 5,
};

export function isWaitingForSpace(torrent: Pick<QueueRow, "error">): boolean {
	return torrent.error === WAITING_SPACE;
}

/** `error` of a direct download whose host cannot be reached right now. It goes on by itself. */
const WAITING_CONNECTION = "waiting_connection";

export function isWaitingForConnection(transfer: Pick<QueueRow, "error">): boolean {
	return transfer.error === WAITING_CONNECTION;
}

/**
 * What arrives first, then the line in its real order, then what waits for the user, then what is finished.
 *
 * Trap: the engine lists torrents by the day they were added, not by `queuePos`.
 */
export function sortQueue<T extends QueueRow>(rows: ReadonlyArray<T>, stateOf: (row: T) => TorrentState): Array<T> {
	const rankOf = (row: T): number => {
		const state = stateOf(row);
		return isHeld(row, state) ? STATE_RANK.error + 0.5 : STATE_RANK[state];
	};
	return [...rows].sort((a, b) => rankOf(a) - rankOf(b) || (a.queuePos ?? 0) - (b.queuePos ?? 0));
}

/**
 * Rows split by series, in the order each series first appears. A series needs two rows to get a section of its own;
 * the rows between two of them share one.
 *
 * @example
 * ```ts
 * groupBySeries(rows, names); // [{ series: "Dandadan", rows: [19, 20] }, { series: null, rows: [frieren, oshiNoKo] }]
 * ```
 */
export function groupBySeries(rows: ReadonlyArray<Torrent>, names: Record<string, ReleaseName>): Array<QueueSection> {
	const keyOf = (torrent: Torrent): string => (names[torrent.name]?.series ?? torrent.name).toLowerCase();
	const bySeries = new Map<string, Array<Torrent>>();
	for (const row of rows) bySeries.set(keyOf(row), [...(bySeries.get(keyOf(row)) ?? []), row]);

	const sections: Array<QueueSection> = [];
	for (const [key, members] of bySeries) {
		const first = members[0];
		if (!first) continue;
		const last = sections[sections.length - 1];
		if (members.length > 1) sections.push({ key, rows: members, series: names[first.name]?.series ?? first.name });
		else if (last?.series === null) last.rows.push(first);
		else sections.push({ key: `single-${first.id}`, rows: [first], series: null });
	}
	return sections;
}

export type SectionSummary = {
	totalBytes: number;
	/** 0 to 1, over all the rows together. */
	fraction: number;
	/** Something in it is arriving right now. */
	moving: boolean;
	pausable: Array<number>;
	resumable: Array<number>;
};

/** One series at a glance, and which of its rows a button for all of them would touch. */
export function summarizeRows(rows: ReadonlyArray<Torrent>, stats: Record<number, TorrentStats>): SectionSummary {
	const summary: SectionSummary = { totalBytes: 0, fraction: 0, moving: false, pausable: [], resumable: [] };
	let doneBytes = 0;
	for (const row of rows) {
		const state = liveState(row, stats[row.id]);
		const { total, fraction } = progressOf(row, stats[row.id]);
		doneBytes += total * fraction;
		summary.totalBytes += total;
		summary.moving ||= state === "downloading";
		// A pause for the whole series is about what still has to arrive. What is shared goes on.
		// The waiting ones first, or each pause would free a slot and start the next of them.
		if (state === "queued") summary.pausable.unshift(row.id);
		else if (canPause(state) && state !== "seeding") summary.pausable.push(row.id);
		if (canResume(row, state) && fraction < 1) summary.resumable.push(row.id);
	}
	summary.fraction = summary.totalBytes > 0 ? doneBytes / summary.totalBytes : 0;
	return summary;
}

/**
 * The whole line after some of its rows changed places among themselves. Rows that were not on screen keep their spot.
 *
 * @example
 * ```ts
 * mergeOrder([1, 2, 3, 4], [4, 2]); // [1, 4, 3, 2]
 * ```
 */
export function mergeOrder(line: ReadonlyArray<number>, moved: ReadonlyArray<number>): Array<number> {
	const next = moved.filter((id) => line.includes(id));
	const places = new Set(next);
	return line.map((id) => (places.has(id) ? (next.shift() ?? id) : id));
}
