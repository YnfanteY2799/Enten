import { create } from "zustand";

import type { PlayerEvent, PlayerKind } from "@/api/Player/index.ts";
import type { UnitKind } from "@/api/Library/index.ts";

/** What the user wants to watch, with what the dialogs show of it. */
export type PlayTarget = {
	fileId: number;
	seriesId: number | null;
	series: string;
	cover: string | null;
	unit: { kind: UnitKind; number: number } | null;
	/** The name of the episode, or of the file when it is none. */
	name: string | null;
	path: string | null;
	/** Left out: where it was left. */
	startS?: number;
};

/** A file of the Library, any other video, or a download that still arrives. */
export type Playing = { fileId: number } | { path: string } | { torrentId: number; index?: number };

/** When the video stops by itself: after the episode, or at a time (`Date.now()`). */
export type Sleep = "episode" | number | null;

type PlayerState = {
	/** Open in a player now, by file. */
	open: ReadonlyMap<number, PlayerEvent>;
	/** The file Enten is about to start: its button waits. */
	starting: number | null;
	/** The small dialog that says what happens. */
	launch: { target: PlayTarget; player: PlayerKind } | null;
	/** What the Watch page was opened for: where to start, and what to show until the video says it. */
	watching: PlayTarget | null;
	/** A video outside the Library that Watch plays. `turn` tells the same one opened again from the first time. */
	video: { path: string; turn: number } | null;
	/** What to show of a download until it says it (F120). */
	arriving: { torrentId: number; title: string; unit: string | null } | null;
	/** Enten's own player is playing, not paused: the idle time of the lock waits. */
	playing: boolean;
	/** Episodes in a row that started by themselves, with nobody touching anything (F43). */
	alone: number;
	sleep: Sleep;
	/** What goes on in the corner of the window (F165). The next episode goes on in it too. */
	mini: Playing | null;
	/** Picture in picture. The next episode goes on in it. */
	pip: boolean;
	/** Waits until a player is picked. `lost`: the one that was picked is gone. */
	picking: { target: PlayTarget; lost: boolean } | null;
	/** Closed without saying where it was. One question at a time. */
	asking: ReadonlyArray<PlayerEvent>;
};

/** What plays now, and what the user is asked about it. `session/parts/player` shows it. */
export const usePlayerStore = create<PlayerState>(() => ({
	open: new Map(),
	starting: null,
	launch: null,
	watching: null,
	video: null,
	arriving: null,
	playing: false,
	alone: 0,
	sleep: null,
	mini: null,
	pip: false,
	picking: null,
	asking: [],
}));

/**
 * Takes in what a player tells.
 *
 * @example
 * ```ts
 * useTauriEvent<PlayerEvent>("enten:player", notePlayer);
 * ```
 */
export function notePlayer(event: PlayerEvent): void {
	usePlayerStore.setState(({ open, launch, asking }) => {
		const next = new Map(open);
		const ended = event.state === "ended";
		if (ended) next.delete(event.fileId);
		else next.set(event.fileId, event);
		return {
			open: next,
			launch: ended && launch?.target.fileId === event.fileId ? null : launch,
			asking: event.ask ? [...asking.filter((one) => one.fileId !== event.fileId), event] : asking,
		};
	});
}

/**
 * The address of the Watch page for what plays.
 *
 * @example
 * ```ts
 * watchRoute({ torrentId: 4, index: 1 }); // "/Watch/Arriving/4/1"
 * ```
 */
export function watchRoute(playing: Playing): string {
	if ("fileId" in playing) return `/Watch/${String(playing.fileId)}`;
	if ("path" in playing) return "/Watch";
	return ["/Watch/Arriving", playing.torrentId, playing.index].filter((part) => part !== undefined).join("/");
}
