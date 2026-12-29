import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { UnitKind } from "@/api/Library/index.ts";

/** `enten`: the one in Enten itself (M18). */
export type PlayerKind = "enten" | "mpv" | "vlc" | "mpc-hc" | "potplayer" | "iina" | "custom";

/** A player this computer has. */
export type PlayerFound = {
	kind: PlayerKind;
	name: string;
	path: string;
	/** Enten can read where it is. The others only tell when they close. */
	follows: boolean;
};

/** `enten:player` (`docs/reference/ipc.md`), about every five seconds while something plays. */
export type PlayerEvent = {
	fileId: number;
	/** `null`: the file is no episode, an opening for example. */
	unitId: number | null;
	/** Every episode in the file, `unitId` first. */
	unitIds: Array<number>;
	seriesId: number | null;
	title: string | null;
	unit: { kind: UnitKind; number: number } | null;
	player: PlayerKind;
	state: "opening" | "playing" | "paused" | "ended";
	/** With `ask`: where it must be by the time it was open. */
	positionS: number | null;
	durationS: number | null;
	/** Nobody knows how far it got, so the user is asked. */
	ask: boolean;
	/** It was watched to the end in this sitting. */
	watched: boolean;
};

export const playerDetectOptions = queryOptions({
	queryKey: ["player", "found"] as const,
	queryFn: () => invoke<Array<PlayerFound>>("player_detect"),
	staleTime: 60_000,
});

/** Without `startS` it goes on where the episode was left. `launched: false`: that file is open already. */
export function playerOpen(fileId: number, startS?: number): Promise<{ launched: boolean; player: PlayerKind }> {
	return invoke("player_open", { fileId, startS });
}

/** *Open with* for one series. `null` goes back to the usual player. */
export function seriesSetPlayer(id: number, kind: PlayerKind | null): Promise<null> {
	return invoke<null>("series_set_player", { id, kind });
}
