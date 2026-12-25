import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/types/common.ts";
import type { SearchFilters } from "@/api/Search/index.ts";

export type HomeBlockType =
	"hero" | "continue" | "followed_new" | "source_latest" | "recently_downloaded" | "airing_today" | "tracker_trending" | "tracker_seasonal" | "tracker_list";

export type HomeLayout = "hero" | "carousel" | "grid" | "list";

export type HomeBlockConfig = {
	limit: number;
	title?: string;
	query?: string;
	hidden?: boolean;
	sourceId?: string;
	layout: HomeLayout;
	filters?: SearchFilters;
	listKind?: "planning" | "current";
	provider?: "anilist" | "mal" | "kitsu";
};

export type HomeBlock = { id: string; mode: Mode; position: number; type: HomeBlockType; config: HomeBlockConfig };

export type HomeBlockItem = {
	title: string;
	poster?: string;
	magnet?: string;
	seriesId?: number;
	sourceId?: string;
	infohash?: string;
	subtitle?: string;
	/** Continue: the episode or chapter you are in the middle of. */
	unit?: { kind: "episode" | "chapter" | "volume" | "special"; number: number };
	safetyBadge?: "clean" | "skipped" | "blocked" | "unchecked";
};

export type HomeEmptyReason = "no_source" | "no_items" | "no_tracker" | "offline_empty" | "error";

export type HomeBlockPayload = {
	stale: boolean;
	error?: string;
	blockId: string;
	fetchedAt: number;
	items: Array<HomeBlockItem>;
	emptyReason?: HomeEmptyReason;
};

export function homeListBlocks(mode: Mode): Promise<Array<HomeBlock>> {
	return invoke<Array<HomeBlock>>("home_list_blocks", { mode });
}

export function homeSaveLayout(mode: Mode, blocks: Array<HomeBlock>): Promise<Array<HomeBlock>> {
	return invoke<Array<HomeBlock>>("home_save_layout", { mode, blocks });
}

export function homeResetLayout(mode: Mode): Promise<Array<HomeBlock>> {
	return invoke<Array<HomeBlock>>("home_reset_layout", { mode });
}

export function homeBlockData(mode: Mode, blockId: string, refresh?: boolean): Promise<HomeBlockPayload> {
	return invoke<HomeBlockPayload>("home_block_data", { mode, blockId, refresh: refresh ?? null });
}

export function homeListBlocksOptions(mode: Mode) {
	return queryOptions({ queryKey: ["home-blocks", mode], queryFn: (): Promise<Array<HomeBlock>> => homeListBlocks(mode) });
}

export function homeBlockDataOptions(mode: Mode, blockId: string) {
	return queryOptions({ queryKey: ["home-block-data", mode, blockId], queryFn: (): Promise<HomeBlockPayload> => homeBlockData(mode, blockId) });
}

export function defaultConfigForType(type: HomeBlockType): HomeBlockConfig {
	switch (type) {
		case "hero":
			return { layout: "hero", limit: 4 };
		case "continue":
			return { layout: "carousel", limit: 3 };
		case "airing_today":
			return { layout: "list", limit: 8 };
		default:
			return { layout: "grid", limit: 6 };
	}
}
