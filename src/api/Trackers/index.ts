import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { MainTracker } from "@/utils/consts/trackers.ts";
import type { SeriesRef } from "@/api/Search/index.ts";

/** `no_client_id`: this version has none for it. `refused`: it does not take the one there is. `resting`: it asked for a pause. */
export type TrackerWhy = "no_client_id" | "refused" | "resting";

/** The list that leads from one tracker to another. `at` in Unix milliseconds. */
export type IdMap = { entries: number; at: number };

export type TrackersStatus = {
	main: MainTracker;
	providers: Array<{ id: MainTracker; ready: boolean; why: TrackerWhy | null }>;
	/** Whose client ID MyAnimeList is asked with. Never the ID itself. */
	malClient: "enten" | "own" | null;
	/** `null` until the user had it fetched. */
	map: IdMap | null;
};

export const trackersStatusOptions = queryOptions({
	queryKey: ["trackers", "status"],
	queryFn: () => invoke<TrackersStatus>("trackers_status"),
});

/** Nothing of any series is lost. `tracker_unavailable` without a client ID for MyAnimeList. */
export function trackersSetMain(provider: MainTracker): Promise<TrackersStatus> {
	return invoke("trackers_set_main", { provider });
}

/** The user's own for MyAnimeList, kept in the keychain. `null` goes back to Enten's. */
export function trackersSetClientId(clientId: string | null): Promise<TrackersStatus> {
	return invoke("trackers_set_client_id", { clientId });
}

/** Fetches the ID map from GitHub, about 6 MB. Only when the user says so. */
export function trackersMapUpdate(): Promise<IdMap> {
	return invoke("trackers_map_update");
}

/** Which entry of a tracker a series is. `null`: none of them. `id_taken` when another series is that one already. */
export function seriesIdSet(seriesId: number, provider: SeriesRef["provider"], id: string | null): Promise<void> {
	return invoke("series_id_set", { seriesId, provider, id });
}
