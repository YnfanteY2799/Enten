import { invoke } from "@tauri-apps/api/core";
import { queryOptions } from "@tanstack/react-query";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

export type Source = {
	type: "rss" | "torznab" | "json" | "html" | "wasm";
	settings: Record<string, unknown>;
	health: "ok" | "slow" | "failing";
	mode: "anime" | "manga" | "both";
	version: string | null;
	repoUrl: string | null;
	unsigned: boolean;
	enabled: boolean;
	priority: number;
	name: string;
	id: string;
};

export type RepoAddResult = {
	name: string;
	signed: boolean;
	pluginCount: number;
};

export type SourcesTestResult = {
	ok: boolean;
	itemCount: number;
	latencyMs: number;
	note?: string | null;
};

export type SourcesFeedType = "rss" | "torznab";

export function sourcesList(mode: Mode): Promise<Array<Source>> {
	return invoke<Array<Source>>("sources_list", { mode });
}

export function reposAdd(url: string, confirmUnsigned: boolean): Promise<RepoAddResult> {
	return invoke<RepoAddResult>("repos_add", { url, confirmUnsigned });
}

export function sourcesTest(url: string, type: SourcesFeedType): Promise<SourcesTestResult> {
	return invoke<SourcesTestResult>("sources_test", { url, type });
}

export function sourcesAddFeed(url: string, type: SourcesFeedType, mode: Mode): Promise<void> {
	return invoke("sources_add_feed", { url, type, mode });
}

export function sourcesListOptions(mode: Mode) {
	return queryOptions({ queryKey: ["sources", mode] as const, queryFn: () => sourcesList(mode) });
}
