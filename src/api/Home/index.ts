import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { SearchFilters, SearchHit } from "@/api/Search/index.ts";
import type { Mode, SafetyBadge } from "@/types/common.ts";
import type { ParsedRelease } from "@/api/Parse/index.ts";

export type HomeBlockType =
	| "hero"
	| "continue"
	| "play_queue"
	| "followed_new"
	| "source_latest"
	| "recently_downloaded"
	| "airing_today"
	| "plan_list"
	| "recently_added"
	| "almost_done"
	| "by_genre"
	| "because_you"
	| "custom_filter"
	| "tonight_30"
	| "followed_week"
	| "finale_soon"
	| "ready_offline"
	| "unread_volumes"
	| "tracker_trending"
	| "tracker_seasonal"
	| "tracker_list"
	| "widget_clock"
	| "widget_search"
	| "widget_downloads"
	| "widget_storage"
	| "widget_next"
	| "widget_numbers"
	| "widget_pick"
	| "widget_note"
	| "widget_todo"
	| "widget_missing"
	| "widget_add"
	| "widget_cleanup"
	| "widget_days"
	| "widget_season";

export type HomeLayout = "hero" | "carousel" | "grid" | "list" | "feature" | "compact" | "timeline" | "ranked" | "week" | "deck" | "mosaic" | "widget";

/** How much of a row a section takes. Neighbours that fit share one. */
export type HomeWidth = "full" | "two_thirds" | "half" | "third";

/** How a section's items come in when it is first seen. */
export type HomeEntrance = "rise" | "drop" | "slide" | "ripple" | "deal" | "turn" | "fade" | "none";

/** How a section draws each card: the Library's five styles (F172), and Home's own. From `tilt` on they move. */
export type HomeCard =
	"poster" | "spine" | "banner" | "info" | "minimal" | "obi" | "stamp" | "photo" | "tilt" | "flip" | "book" | "tide" | "drift" | "foil" | "shoji" | "season";

/** The rule of a `custom_filter` section. What is left out does not narrow. */
export type HomeFilter = {
	genre?: string;
	minYear?: number;
	unwatchedOnly?: boolean;
	sort?: "recent" | "title" | "year" | "progress";
	status?: "any" | "active" | "planned" | "completed";
};

export type HomeBlockConfig = {
	limit: number;
	title?: string;
	query?: string;
	genre?: string;
	hidden?: boolean;
	sourceId?: string;
	layout: HomeLayout;
	/** The one its type has when left out (`cardOf`). */
	card?: HomeCard;
	/** The one its layout has when left out (`ownEntrance`). */
	entrance?: HomeEntrance;
	/** All of the row for a section and a third for a widget, when left out (`widthOf`). */
	width?: HomeWidth;
	/** The words of a note widget. */
	note?: string;
	filter?: HomeFilter;
	seedSeriesId?: number;
	filters?: SearchFilters;
	listKind?: "planning" | "current";
	provider?: "anilist" | "mal" | "kitsu";
};

export type HomeBlock = { id: string; mode: Mode; position: number; type: HomeBlockType; config: HomeBlockConfig };

export type HomeUnitKind = "episode" | "chapter" | "volume" | "special";

/** Why a card is in its section, as numbers. `noteText` puts them into words. Times are Unix milliseconds. */
export type HomeNote =
	| { kind: "paused"; minutes: number | null }
	| { kind: "tonight"; count: number; minutes: number }
	/** *Play queue*: how long it is, and whether it is on this computer. */
	| { kind: "queued"; minutes: number | null; here: boolean }
	| { kind: "left"; count: number }
	| { kind: "finale"; count: number }
	| { kind: "on_disk"; count: number }
	| { kind: "unread"; count: number; volumes: number | null }
	| { kind: "airs"; unit: number | null; at: number; about: boolean }
	| { kind: "released"; unit: number; at: number }
	| { kind: "added"; at: number }
	| { kind: "downloaded"; at: number }
	/** *Daily calendar*: out at `at`. `expected` when only the weekly rhythm says so, `here` when it is on this computer. */
	| { kind: "on_air"; unit: number | null; at: number; expected: boolean; here: boolean }
	/** *Daily calendar*: how many landed on this computer that day. `unit` when it is one. */
	| { kind: "arrived"; count: number; unit: number | null; at: number }
	/** Out and not on this computer: how many, and the first few by number. */
	| { kind: "missing"; count: number; units: Array<number> }
	| { kind: "length"; count: number; year: number | null }
	| { kind: "shares"; genres: Array<string> };

export type HomeBlockItem = {
	title: string;
	/** The name release groups use, for looking it up in Search. */
	romaji?: string;
	native?: string;
	poster?: string;
	banner?: string;
	/** The cover's main colour. */
	color?: string;
	seriesId?: number;
	/** 0 to 1: of the unit in Continue, of the series elsewhere. */
	progress?: number;
	/** Continue: the episode or chapter you are in the middle of. */
	unit?: { kind: HomeUnitKind; number: number };
	unitId?: number;
	/** Continue: its file, while it is on this computer. */
	fileId?: number;
	/** Continue: the picture it was left at, as a `data:` URL. */
	frame?: string;
	note?: HomeNote;
	/** A finished download. */
	torrentId?: number;
	sizeBytes?: number;
	safetyBadge?: SafetyBadge;
	/** A release a source lists. */
	release?: SearchHit;
	/** What the release's name says, for `release` and `torrentId`. */
	parsed?: ParsedRelease;
	/** The same release in each quality it is listed in, the sharpest first. `release` is the one to start on. */
	versions?: Array<HomeVersion>;
};

export type HomeVersion = { release: SearchHit; parsed: ParsedRelease };

export type HomeEmptyReason = "no_source" | "source_off" | "no_items" | "no_tracker" | "error";

export type HomeSection = {
	items: Array<HomeBlockItem>;
	/** How many match in all, before the section's limit. */
	total: number;
	/** What the section is about: the genre, the seed's title or the source's name. */
	about?: string;
	/** Only for *Library in numbers*. */
	numbers?: HomeNumbers;
};

/** One mode's library, counted. `done` and `onDisk` are episodes or chapters. */
export type HomeNumbers = { series: number; finished: number; done: number; onDisk: number; bytes: number };

export type HomeBlockPayload = HomeSection & {
	/** `items` are from before: the source did not answer just now (`error`). */
	stale: boolean;
	error?: string;
	blockId: string;
	fetchedAt: number;
	emptyReason?: HomeEmptyReason;
};

export type TonightUnit = {
	unitId: number;
	fileId: number;
	kind: HomeUnitKind;
	number: number;
	/** Another series that goes in this place. */
	of: { seriesId: number; title: string } | null;
};

/** F161: one series that fits a length of evening, from the episode or chapter you are on. */
export type TonightPick = {
	length: "half_hour" | "evening" | "long_night";
	seriesId: number;
	title: string;
	cover: string | null;
	units: Array<TonightUnit>;
	minutes: number;
};

/** What the section builder offers beside the layout (F68). */
export type HomeBuilder = {
	previews: Array<HomeSection & { type: HomeBlockType }>;
	/** Genres and tags of the library, the most common first. */
	genres: Array<string>;
	/** Series *Because you liked* can start from, the best liked first. */
	seeds: Array<{ seriesId: number; title: string }>;
};

export function homeListBlocks(mode: Mode): Promise<Array<HomeBlock>> {
	return invoke<Array<HomeBlock>>("home_list_blocks", { mode });
}

export function homeSaveLayout(mode: Mode, blocks: ReadonlyArray<HomeBlock>): Promise<Array<HomeBlock>> {
	return invoke<Array<HomeBlock>>("home_save_layout", { mode, blocks });
}

export function homeResetLayout(mode: Mode): Promise<Array<HomeBlock>> {
	return invoke<Array<HomeBlock>>("home_reset_layout", { mode });
}

/** `refresh` asks a source again before its last answer is old. */
export function homeBlockData(mode: Mode, blockId: string, refresh = false): Promise<HomeBlockPayload> {
	return invoke<HomeBlockPayload>("home_block_data", { mode, blockId, refresh });
}

export function homeListBlocksOptions(mode: Mode) {
	return queryOptions({ queryKey: ["home-blocks", mode] as const, queryFn: () => homeListBlocks(mode) });
}

/** What every section of one Home shows. */
export function homeBlocksDataKey(mode: Mode) {
	return ["home-block-data", mode] as const;
}

export function homeBlockDataOptions(mode: Mode, blockId: string) {
	return queryOptions({ queryKey: [...homeBlocksDataKey(mode), blockId] as const, queryFn: () => homeBlockData(mode, blockId) });
}

export function homeBuilderOptions(mode: Mode) {
	return queryOptions({ queryKey: ["home-builder", mode] as const, queryFn: () => invoke<HomeBuilder>("home_builder", { mode }) });
}

/** At most one for each length. */
export function homeTonightOptions(mode: Mode) {
	return queryOptions({ queryKey: ["home-tonight", mode] as const, queryFn: () => invoke<Array<TonightPick>>("home_tonight", { mode }) });
}
