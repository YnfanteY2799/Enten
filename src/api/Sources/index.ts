import { invoke } from "@tauri-apps/api/core";
import { queryOptions } from "@tanstack/react-query";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";

export type SourcesTestResult = {
	ok: boolean;
	itemCount: number;
	latencyMs: number;
	capabilities?: Array<string>;
	note?: string | null;
};

/** One `sources_check` / `enten:source-health` row (F83). */
export type SourceCheckResult = {
	id: string;
	ok: boolean;
	latencyMs?: number | null;
	error?: string | null;
};

/** Spark payload from `sources_health`: up to 24 heights (0 = no answer), newest last. */
export type SourceHealthSnapshot = {
	id: string;
	history: Array<number>;
	lastError?: string | null;
	checkedAt: number;
	checkCount?: number;
	answeredPct?: number;
	medianMs?: number | null;
	lastLatencyMs?: number | null;
	lastOk?: boolean;
};

export type SourcePrefs = {
	pin: boolean;
	useFor: "both" | "search" | "auto" | string;
	lang: "any" | "en" | "es" | "ja" | string;
	quality: string;
	groups: Array<string>;
	allowNsfw: boolean;
	rateRps: number | null;
	trustedOnly: boolean;
	minSeeders: number;
};

export type TrySearchItem = {
	name: string;
	group: string;
	quality: string;
	size: string;
};

export type TrySearchResult = {
	ok: boolean;
	ms: number;
	total: number;
	items: Array<TrySearchItem>;
	error?: string | null;
};

export type AvailablePlugin = {
	id: string;
	name: string;
	version: string;
	mode: string;
	lang: string;
	type: string;
	nsfw: boolean;
	repoUrl: string;
	repoName: string;
	installed: boolean;
	installedVersion?: string | null;
	deprecated?: string | null;
};

/** F85 Look-before-you-trust (`repos_preview`). */
export type RepoPreview = {
	name: string;
	host: string;
	url: string;
	signed: boolean;
	fingerprint: string | null;
	alreadyAdded: boolean;
	byMode: { anime: number; manga: number; both: number };
	byLang: Array<{ lang: string; count: number }>;
	nsfwCount: number;
	hosts: Array<string>;
	wasmCount: number;
	sampleNames: Array<string>;
	pluginCount: number;
};

/** F88 share payload (`enten-sources` v1). */
export type ExportedSources = {
	format: string;
	version: number;
	exported: string;
	repos: Array<{ url: string; name: string; signed: boolean }>;
	sources: Array<{
		id: string;
		name: string;
		mode: string;
		type: string;
		lang: string;
		url: string | null;
		repo: string | null;
		version: string | null;
		order: number;
		enabled: boolean;
		pinned: boolean;
		prefs: { use: string; lang: string; quality: string; groups: Array<string>; rate: number | null };
		categories: Array<string>;
		trustedOnly: boolean;
		minSeeders: number;
	}>;
};

export type ImportRead = {
	data: ExportedSources;
	newSources: number;
	existingSources: number;
	newRepos: number;
	skippedSecrets: number;
	sources: Array<{ id: string; name: string; mode: string; type: string; lang: string; alreadyHere: boolean }>;
	repos: Array<{ url: string; name: string; alreadyHere: boolean }>;
};

export type ImportApplyResult = { added: number; updated: number; skipped: number };

export type SourcesFeedType = "rss" | "torznab";

/** Health as the Rust engine reports it (`Health` in `src-tauri/src/sources/types.rs`). */
export type SourceHealthState = "ok" | "slow" | "failing";

export type Source = {
	type: "rss" | "torznab" | "json" | "html" | "wasm";
	settings: Record<string, unknown>;
	health: SourceHealthState;
	mode: "anime" | "manga" | "both";
	version: string | null;
	repoUrl: string | null;
	unsigned: boolean;
	enabled: boolean;
	priority: number;
	nsfw: boolean;
	name: string;
	id: string;
};

export type Repo = {
	url: string;
	name: string;
	signed: boolean;
	publicKey: string | null;
	pluginCount: number;
	local: boolean;
};

/** @deprecated Prefer `Repo` — kept for Setup panels that already import this name. */
export type RepoAddResult = Repo;

export function sourcesList(mode: Mode): Promise<Array<Source>> {
	return invoke<Array<Source>>("sources_list", { mode });
}

export function reposList(): Promise<Array<Repo>> {
	return invoke<Array<Repo>>("repos_list");
}

export function reposPreview(url: string): Promise<RepoPreview> {
	return invoke<RepoPreview>("repos_preview", { url });
}

export function reposAdd(url: string, confirmUnsigned: boolean): Promise<Repo> {
	return invoke<Repo>("repos_add", { url, confirmUnsigned });
}

export function sourcesExport(): Promise<ExportedSources> {
	return invoke<ExportedSources>("sources_export");
}

export function sourcesImportRead(text: string): Promise<ImportRead> {
	return invoke<ImportRead>("sources_import_read", { text });
}

export function sourcesImportApply(data: ExportedSources, pick: ReadonlyArray<string>, replace: boolean): Promise<ImportApplyResult> {
	return invoke<ImportApplyResult>("sources_import_apply", { data, pick: [...pick], replace });
}

export function reposRemove(url: string): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("repos_remove", { url });
}

export function reposRefresh(url?: string): Promise<Array<Repo>> {
	return invoke<Array<Repo>>("repos_refresh", { url: url ?? null });
}

export function sourcesTest(url: string, type: SourcesFeedType, apiKey?: string): Promise<SourcesTestResult>;
export function sourcesTest(args: { sourceId: string }): Promise<SourcesTestResult>;
export function sourcesTest(
	urlOrArgs: string | { sourceId: string },
	type?: SourcesFeedType,
	apiKey?: string,
): Promise<SourcesTestResult> {
	if (typeof urlOrArgs === "object") {
		return invoke<SourcesTestResult>("sources_test", { sourceId: urlOrArgs.sourceId });
	}
	return invoke<SourcesTestResult>("sources_test", { url: urlOrArgs, type, apiKey: apiKey ?? null });
}

/** Light health probe. Empty `ids` checks every enabled source. */
export function sourcesCheck(ids: ReadonlyArray<string>, timeoutSec?: number): Promise<Array<SourceCheckResult>> {
	return invoke<Array<SourceCheckResult>>("sources_check", {
		ids: [...ids],
		timeoutSec: timeoutSec ?? null,
	});
}

export function sourcesHealth(mode: Mode): Promise<Array<SourceHealthSnapshot>> {
	return invoke<Array<SourceHealthSnapshot>>("sources_health", { mode });
}

export function sourcesGetPrefs(id: string): Promise<SourcePrefs> {
	return invoke<SourcePrefs>("sources_get_prefs", { id });
}

export function sourcesSetPrefs(id: string, prefs: SourcePrefs): Promise<SourcePrefs> {
	return invoke<SourcePrefs>("sources_set_prefs", { id, prefs });
}

export function sourcesTrySearch(id: string, query: string): Promise<TrySearchResult> {
	return invoke<TrySearchResult>("sources_try_search", { id, query });
}

export function sourcesAvailable(mode: Mode): Promise<Array<AvailablePlugin>> {
	return invoke<Array<AvailablePlugin>>("sources_available", { mode });
}

export function sourcesAddFeed(url: string, type: SourcesFeedType, mode: Mode, apiKey?: string, name?: string): Promise<Source> {
	return invoke<Source>("sources_add_feed", {
		url,
		type,
		mode,
		apiKey: apiKey ?? null,
		name: name ?? null,
	});
}

export function sourcesImportManifest(path: string, mode?: Mode): Promise<Source> {
	return invoke<Source>("sources_import_manifest", { path, mode: mode ?? null });
}

export function sourcesAddLocalRepo(path: string, confirmUnsigned = true): Promise<Repo> {
	return invoke<Repo>("sources_add_local_repo", { path, confirmUnsigned });
}

export function sourcesWatchLocal(path: string, enabled: boolean): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("sources_watch_local", { path, enabled });
}

export function sourcesInstall(repoUrl: string, id: string): Promise<Source> {
	return invoke<Source>("sources_install", { repoUrl, id });
}

export function sourcesRemove(id: string): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("sources_remove", { id });
}

export function sourcesSetEnabled(id: string, enabled: boolean): Promise<Source> {
	return invoke<Source>("sources_set_enabled", { id, enabled });
}

export function sourcesReorder(mode: Mode, ids: Array<string>): Promise<Array<Source>> {
	return invoke<Array<Source>>("sources_reorder", { mode, ids });
}

export function sourcesListOptions(mode: Mode) {
	return queryOptions({ queryKey: ["sources", mode] as const, queryFn: () => sourcesList(mode) });
}

export function sourcesHealthOptions(mode: Mode) {
	return queryOptions({
		queryKey: ["sources-health", mode] as const,
		queryFn: () => sourcesHealth(mode),
	});
}

export function sourcesPrefsOptions(id: string) {
	return queryOptions({
		queryKey: ["sources-prefs", id] as const,
		queryFn: () => sourcesGetPrefs(id),
	});
}

export function sourcesAvailableOptions(mode: Mode) {
	return queryOptions({
		queryKey: ["sources-available", mode] as const,
		queryFn: () => sourcesAvailable(mode),
	});
}

export function reposListOptions() {
	return queryOptions({ queryKey: ["repos"] as const, queryFn: () => reposList() });
}
