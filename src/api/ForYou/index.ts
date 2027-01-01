import { LIBRARY_KEY, type ListStatus } from "@/api/Library/index.ts";
import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

/** What speaks for a series. Never a score: each is one sentence. */
export type PickReason =
	/** It goes on with one the user finished. */
	| { kind: "after"; title: string }
	/** So many people on AniList who liked `title` say so. */
	| { kind: "liked"; title: string; votes: number }
	| { kind: "shares"; title: string; genres: Array<string> }
	/** `share`: how much of the user's time goes to the genre, in percent. */
	| { kind: "genre"; genre: string; share: number }
	/** `seen`: how many of theirs the user finished. */
	| { kind: "maker"; name: string; studio: boolean; seen: number; followed: boolean }
	/** So many of its episodes or chapters are on this computer. */
	| { kind: "here"; count: number }
	| { kind: "planned"; place: number }
	| { kind: "week" }
	| { kind: "length"; count: number }
	| { kind: "score"; score: number }
	| { kind: "loved" }
	/** Unix milliseconds, here and in `coming`. */
	| { kind: "finished"; at: number }
	| { kind: "coming"; at: number };

/** The first episode or chapter, when it is on this computer. */
export type PickStart = { fileId: number; kind: "episode" | "chapter" | "volume"; number: number };

export type Pick = {
	series: SeriesCard;
	/** `null`: not in the library. */
	status: ListStatus | null;
	/** What it was ranked by. */
	reason: PickReason;
	/** What else speaks for it. Only tonight's pick has them. */
	more: Array<PickReason>;
	start: PickStart | null;
};

export type Mood = "quiet" | "tense" | "light";

export type Maker = { personId: number | null; name: string; studio: boolean; seen: number; followed: boolean; next: Pick };

export type PickWeights = Record<"after" | "liked" | "genres" | "maker" | "here" | "planned" | "week", number>;

export type ForYou = {
	/** `recommendations.enabled`. */
	on: boolean;
	finished: number;
	/** With fewer finished ones there is only `plan`. */
	needed: number;
	tonight: Pick | null;
	because: Array<{ series: SeriesCard; picks: Array<Pick> }>;
	moods: Array<{ mood: Mood; picks: Array<Pick> }>;
	makers: Array<Maker>;
	again: Array<Pick>;
	plan: Array<Pick>;
	/** How many the user said are not for them. */
	dismissed: number;
	weights: PickWeights;
};

/** Under the key of the library: what changes there, and what AniList answers later, makes it stale (`enten:library-changed`). */
export function forYouOptions(mode: Mode) {
	return queryOptions({
		queryKey: [LIBRARY_KEY, mode, "foryou"] as const,
		queryFn: () => invoke<ForYou>("foryou_get", { mode }),
		// A read on this computer. The settings it goes by can have changed on another page.
		staleTime: 0,
		retry: false,
	});
}

/** *Not interested*, and its Undo with `on: false`. */
export function recoDismissSet(mode: Mode, { seriesRef, seriesId }: SeriesCard, on: boolean): Promise<null> {
	return invoke<null>("reco_dismiss_set", { mode, series: { seriesRef, seriesId }, on });
}

/** All of a mode count again. */
export function recoDismissClear(mode: Mode): Promise<null> {
	return invoke<null>("reco_dismiss_clear", { mode });
}
