import { useSearchParams } from "react-router";
import { useMemo } from "react";

import type { Mode } from "@/components/ui/sidebar/utils/types.ts";
import type { SourceEntry } from "./types.ts";

/*
 * PLACEHOLDER DATA — every source, count and date on the Sources page comes from this file until the Rust commands are wired in.
 * The names and states mirror the RC-13 screenshots. Nothing here is real, and nothing here is saved.
 *
 * ponytail: demo states ride on the URL (`#/Sources?demo=empty|resting|failing|ok`, `&start=1`) so each hero sentence can be checked without editing code.
 * Ceiling: dev scaffolding. Delete this file when `sources_list` / `repos_list` replace it; the page only reads `useSourcesPlaceholders`.
 */

const ANIME_SOURCES: ReadonlyArray<SourceEntry> = [
	{ id: "nyaa-rss", name: "Nyaa (RSS)", enabled: true, health: "ok" },
	{ id: "home-jackett", name: "Home Jackett", enabled: true, health: "slow" },
	{ id: "hikari", name: "Hikari Index", enabled: true, health: "ok" },
	{ id: "tsukimi", name: "Tsukimi Feed", enabled: false, health: "failing" },
	{ id: "jkanime", name: "JKAnime", enabled: true, health: "ok" },
];

const MANGA_SOURCES: ReadonlyArray<SourceEntry> = [
	{ id: "nyaa-lit", name: "Nyaa · Literature (RSS)", enabled: true, health: "ok" },
	{ id: "tankobon", name: "Tankōbon Index", enabled: true, health: "ok" },
	{ id: "example-cbz", name: "Example CBZ shelf", enabled: true, health: "ok" },
	{ id: "home-prowlarr", name: "Prowlarr", enabled: true, health: "slow" },
];

const SOURCES_BY_MODE: Record<Mode, ReadonlyArray<SourceEntry>> = { anime: ANIME_SOURCES, manga: MANGA_SOURCES };

const SCENARIOS = ["slow", "ok", "failing", "resting", "empty"] as const;

type PlaceholderScenario = (typeof SCENARIOS)[number];

export type PlaceholderSources = {
	sources: Array<SourceEntry>;
	repoCount: number;
	/** Already worded for the hero: "2 min ago". */
	lastCheck: string;
	/** Forces the Start here guide. The real rule is `repoCount === 0 || sources.length === 0`. */
	showStart: boolean;
	/** Whether any source has been checked yet (Start here, step 3). */
	hasChecked: boolean;
};

function readScenario(raw: string | null): PlaceholderScenario {
	return SCENARIOS.find((scenario) => scenario === raw) ?? "slow";
}

function applyScenario(base: ReadonlyArray<SourceEntry>, scenario: PlaceholderScenario): Array<SourceEntry> {
	switch (scenario) {
		case "empty":
			return [];
		case "ok":
			return base.map((source) => ({ ...source, enabled: true, health: "ok" }));
		case "failing":
			return base.map((source, index) => (index === 0 ? { ...source, health: "failing" } : source));
		case "resting":
			return base.map((source) => ({ ...source, enabled: false }));
		default:
			return [...base];
	}
}

/** The one door to placeholder data: swap its body for the Tauri calls and the page does not change. */
export function useSourcesPlaceholders(mode: Mode): PlaceholderSources {
	// Hooks
	const [params] = useSearchParams();

	// Constants
	const scenario = readScenario(params.get("demo"));
	const showStart = params.get("start") === "1";

	// Memoized Constants
	return useMemo(
		() => ({
			sources: applyScenario(SOURCES_BY_MODE[mode], scenario),
			repoCount: scenario === "empty" ? 0 : 1,
			lastCheck: "2 min ago",
			hasChecked: false,
			showStart,
		}),
		[mode, scenario, showStart],
	);
}
