import { invoke } from "@tauri-apps/api/core";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

export type SearchFilters = {
	resolution?: string | null;
	group?: string | null;
	trustedOnly?: boolean | null;
	minSeeders?: number | null;
	batches?: boolean | null;
};

export type SearchHit = {
	title: string;
	magnet: string | null;
	torrentUrl: string | null;
	infohash: string | null;
	sizeBytes: number | null;
	seeders: number | null;
	leechers: number | null;
	publishedUnix: number | null;
	trusted: boolean;
	remake: boolean;
	category: string | null;
	detailsUrl: string | null;
	sourceId: string;
	alsoOn: Array<string>;
	sourceCount: number;
	/** From the source's own preferences (quality, groups, language). Higher sorts first. */
	rank?: number;
};

export type SearchHandle = { handle: string };

export type SearchResultsStatus = "partial" | "done" | "error";

export type SearchResultsEvent = {
	handle: string;
	status: SearchResultsStatus;
	items: Array<SearchHit>;
	errors?: Array<{ code?: string; message?: string }>;
};

export function searchQuery(mode: Mode, query: string, filters?: SearchFilters): Promise<SearchHandle> {
	return invoke<SearchHandle>("search_query", { mode, query, filters: filters ?? null });
}

export function searchCancel(handle: string): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("search_cancel", { handle });
}
