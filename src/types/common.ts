import type { SourceHealthState } from "@/api/Sources/index.ts";

/** Which half of the app is showing. Every list, search and setting is scoped to it. */
export type Mode = "anime" | "manga";

/** Which seasons the seasonal scene follows. */
export type Hemisphere = "north" | "south";

/** A torrent in flight, as the sidebar lists it. */
export type Transfer = {
	id: string;
	title: string;
	doneBytes: number;
	/** `null` until the size is known. */
	totalBytes: number | null;
	pct: number;
	bps: number;
	/** The engine's own guess; `null` while there is none. */
	etaSecs: number | null;
	state: "downloading" | "paused" | "queued";
};

/** Which transfer, and what it is doing. Without the numbers, which change every second. */
export type QueuedTransfer = Pick<Transfer, "id" | "title" | "state">;

/** An installed source, as the sidebar lists it. */
export type SourceHealth = {
	id: string;
	name: string;
	health: SourceHealthState;
	/** Its typical answer in milliseconds; `null` until a check was answered. */
	latency: number | null;
	/** Turned off: Search does not ask it, and its health does not count. */
	resting: boolean;
};

/** Kinds of event the bell panel lists. Mirrors RC-12's notice kinds. */
export type NoticeKind = "completed" | "grabbed" | "nothing" | "source" | "conflict" | "reconnect" | "update" | "disk";

export type SidebarNotice = {
	kind: NoticeKind;
	title: string;
	read: boolean;
	body: string;
	id: string;

	/** `HH:mm` for today, else a day name. The panel groups on that. */
	at: string;

	/** Where the row goes, as a route without the leading slash (`downloads`, `sync?tab=conflicts`). */
	to?: string;
};

/** One half-hour of the bandwidth schedule: 0 full speed, 1 limited, 2 paused. */
export type ScheduleCell = 0 | 1 | 2;

/** Named entrance choreographies. `"auto"` picks from the active app palette. `"scene"` is an alias of `"sakura-scatter"`. */
export type EntranceName = "subtle" | "ink" | "shoji" | "sakura-scatter" | "scene" | "katana" | "goo" | "neon" | "none";

export type EntranceProp = "auto" | EntranceName;

/** What a Safety chip says about a torrent or one of its files. */
export type SafetyBadge = "clean" | "skipped" | "blocked" | "unchecked";
