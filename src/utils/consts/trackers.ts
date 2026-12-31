import type { SeriesRef } from "@/api/Search/index.ts";

/** Who can tell Enten about series. `local`: nobody is asked. */
export type MainTracker = SeriesRef["provider"] | "local";

export const TRACKERS: ReadonlyArray<MainTracker> = ["anilist", "mal", "kitsu", "local"];

/** What each is called in a sentence. In Local it is Enten itself that looks. */
export const TRACKER_NAMES: Readonly<Record<MainTracker, string>> = { anilist: "AniList", mal: "MyAnimeList", kitsu: "Kitsu", local: "Enten" };
