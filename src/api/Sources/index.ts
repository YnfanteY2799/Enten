import { invoke } from "@tauri-apps/api/core";
import { queryOptions } from "@tanstack/react-query";

import type { Mode } from "@/types/common.ts";

export type SourcesTestResult = {
	ok: boolean;
	itemCount: number;
	latencyMs: number;
	note?: string | null;
	capabilities?: Array<string>;
};

/** Why a check got no answer, as `sources/fail.rs` sorts the raw error: the page puts it in plain words. */
export type FailReason = {
	kind:
		| "timeout"
		| "http"
		| "badKey"
		| "badFeed"
		| "badJson"
		| "noHost"
		| "unreachable"
		| "tls"
		| "blockedHost"
		| "tooLarge"
		| "brokenSource"
		| "needsLater"
		| "other";
	/** The HTTP status, for `http`. */
	status?: number;
	/** How long it waited, for `timeout`. */
	seconds?: number;
};

/** One `sources_check` / `enten:source-health` row (F83). `error` is the raw text, `reason` its kind. */
export type SourceCheckResult = { id: string; ok: boolean; error?: string | null; reason?: FailReason | null; latencyMs?: number | null };

/** One stored check: Unix seconds, whether it answered, how fast, and why not. */
export type HealthCheck = { at: number; ok: boolean; latencyMs?: number | null; error?: string | null; reason?: FailReason | null };

/** Spark payload from `sources_health`: up to 24 heights (0 = no answer), newest last. */
export type SourceHealthSnapshot = {
	id: string;
	history: Array<number>;
	/** The raw text of the newest check's failure: the sheet shows it under *Details*. */
	lastError?: string | null;
	lastReason?: FailReason | null;
	checkedAt: number;
	checkCount?: number;
	answeredPct?: number;
	medianMs?: number | null;
	lastLatencyMs?: number | null;
	lastOk?: boolean;
	/** The real checks behind `history`, oldest first (no padding). */
	checks?: Array<HealthCheck>;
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
	/** Category ids Search asks; empty leaves the source's own choice. */
	categories: Array<string>;
	/** The manifest's categories for this source's mode. Read only: ignored when saved. */
	categoryChoices?: Array<CategoryChoice>;
};

/** One source a scheduled check found had just stopped answering; `error` is the raw text, `reason` its kind. */
export type StoppedSource = { id: string; name: string; mode: "anime" | "manga" | "both"; error: string | null; reason: FailReason | null };

/** `enten:sources-stopped`: sources a scheduled check found had just stopped answering (F83); each is sent once per outage. */
export type SourcesStopped = { stopped: Array<StoppedSource> };

/** `enten:sources-back`: resting sources the schedule found answering again and switched back on. */
export type SourcesBack = { back: Array<{ id: string; name: string; mode: "anime" | "manga" | "both" }> };

/** One source an update replaced, from which version to which. */
export type UpdatedSource = { id: string; name: string; mode: "anime" | "manga" | "both"; from: string | null; to: string };

/** `enten:sources-updated`: what the daily schedule updated by itself (F85); sent only when it updated something. */
export type SourcesUpdated = {
	updated: Array<UpdatedSource>;
	/** Updates left for the user in Available: they may reach a new site or run another way. */
	waiting: number;
};

export type CategoryChoice = { id: string; label: string; mode: "anime" | "manga" | null; default: boolean };

/** *What it may do* on the sheet (F86). */
export type SourcePermissions = {
	/** 1: a built-in reader; 2: a WASM extension in the sandbox. */
	tier: 1 | 2;
	/** Every host it may contact; requests elsewhere are refused. */
	hosts: Array<string>;
	/** Key fingerprint (`xxxx xxxx xxxx xxxx`) of its repository or its pinned author. */
	signer?: string;
	unsigned: boolean;
};

export type TrySearchItem = { name: string; group: string; quality: string; sizeBytes: number | null };

export type TrySearchResult = {
	ms: number;
	ok: boolean;
	total: number;
	error?: string | null;
	/** `error` sorted for the plain words. */
	reason?: FailReason | null;
	items: Array<TrySearchItem>;
	/** Per release found, what another source would list it under: its infohash and its bare name. One in common makes it the same. */
	releases: Array<Array<string>>;
	/** The resolutions among them, highest first. */
	resolutions: Array<string>;
	/** It cannot be searched, so the title was looked for in its newest releases. */
	newestOnly: boolean;
};

export type AvailablePlugin = {
	id: string;
	name: string;
	mode: string;
	lang: string;
	type: string;
	nsfw: boolean;
	repoUrl: string;
	version: string;
	repoName: string;
	installed: boolean;
	deprecated?: string | null;
	installedVersion?: string | null;
	/** Installed from this repository, and the index lists a later version (the backend compares the numbers). */
	update: boolean;
	/** For an update of a source installed from this repository: hosts its index lists that the installed version cannot reach. */
	newHosts: Array<string>;
	/** For such an update: how the installed version runs, when the new one runs another way. */
	wasType: Source["type"] | null;
};

/** F85 Look-before-you-trust (`repos_preview`). */
export type RepoPreview = {
	url: string;
	name: string;
	host: string;
	signed: boolean;
	nsfwCount: number;
	wasmCount: number;
	pluginCount: number;
	hosts: Array<string>;
	alreadyAdded: boolean;
	fingerprint: string | null;
	/** The key the index names (`ed25519:…`): *Trust the new key* passes back exactly this one. */
	publicKey?: string | null;
	/** It carries a signature that does not verify with its own key: nothing here can be trusted. */
	signatureBroken?: boolean;
	/** For a repository already added: what Enten pinned when it was added. */
	pinned?: { signed: boolean; fingerprint: string | null } | null;
	sampleNames: Array<string>;
	byLang: Array<{ lang: string; count: number }>;
	byMode: { anime: number; manga: number; both: number };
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
		order: number;
		pinned: boolean;
		enabled: boolean;
		url: string | null;
		minSeeders: number;
		repo: string | null;
		trustedOnly: boolean;
		version: string | null;
		categories: Array<string>;
		prefs: { use: string; lang: string; quality: string; groups: Array<string>; rate: number | null };
	}>;
};

export type ImportRead = {
	newRepos: number;
	newSources: number;
	data: ExportedSources;
	skippedSecrets: number;
	existingSources: number;
	repos: Array<{ url: string; name: string; alreadyHere: boolean }>;
	sources: Array<{ id: string; name: string; mode: string; type: string; lang: string; alreadyHere: boolean }>;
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
	/** The manifest's language: a BCP 47 tag (`en`, `es-419`) or `multi`. */
	lang: string;
	/** *Always ask* (F84): in order, asked even after an earlier source found the title. */
	pinned: boolean;
	enabled: boolean;
	priority: number;
	nsfw: boolean;
	/** Followed titles whose rule names this source (F87); a rule that asks every source does not count. */
	titleCount: number;
	/** Downloads added from its search results, kept when they are removed (`source_prefs.found_count`). */
	foundCount: number;
	/** When the last of them was added, in Unix seconds. */
	foundAt: number | null;
	/** Searches it answered while another source answered too. */
	searchesCompared: number;
	/** Of those, the ones where it had a release no other source had. */
	searchesAdded: number;
	/** Resting until it answers again: the schedule goes on checking it and then switches it back on. */
	waitsToAnswer: boolean;
	/** The keys it can be given. Never their values. */
	keys: Array<SourceKey>;
	/**
	 * Why Search passes over an installed 18+ source: the 18+ filter is on (`hide18`), or it is off but the source's own *Allow 18+ results*
	 * is not on (`notAllowed`). Only `sourcesPageOptions` lists such sources.
	 */
	ineligible: "hide18" | "notAllowed" | null;
	name: string;
	id: string;
};

/** A key a source asks the user for, such as Torznab's API key. */
export type SourceKey = {
	key: string;
	label: string;
	/** One is stored, in the OS keychain. */
	set: boolean;
	/** It cannot work without one. */
	required: boolean;
};

export type Repo = {
	url: string;
	name: string;
	signed: boolean;
	publicKey: string | null;
	pluginCount: number;
	local: boolean;
	/** When the index was last fetched (read, for a local folder), in Unix seconds; `null` if never. */
	fetchedAt: number | null;
	/** F85: this repository's own Auto-update; `null` follows `sources.autoUpdate`. */
	autoUpdate: boolean | null;
	/** Why its last refresh failed; its updates wait until one is good. `null` when it was good. */
	problem?: RepoProblem | null;
};

/**
 * What stopped a repository's last refresh: signed with a new key (*Look again* can trust it), no longer signed, a
 * signature that matches no key, or not fetched at all.
 */
export type RepoProblem = {
	kind: "keyChanged" | "unsignedNow" | "badSignature" | "failing";
	/** When this run of failures began, in Unix seconds. */
	since: number;
	/** The raw text of the newest failure. */
	error: string;
	/** For `failing`: `error` sorted for the plain words. */
	reason?: FailReason;
	/** For `keyChanged`: the new key's fingerprint. */
	fingerprint?: string;
};

/** @deprecated Prefer `Repo` — kept for Setup panels that already import this name. */
export type RepoAddResult = Repo;

/** `all` also lists the 18+ sources the filter keeps out of Search (`Source.ineligible`): only for the Sources page. */
export function sourcesList(mode: Mode, all = false): Promise<Array<Source>> {
	return invoke<Array<Source>>("sources_list", { mode, all });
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

/** F85: pins the key a repository's preview showed after its key changed; `null` trusts it unsigned. */
export function reposTrustKey(url: string, publicKey: string | null): Promise<Repo> {
	return invoke<Repo>("repos_trust_key", { url, publicKey });
}

export function sourcesExport(): Promise<ExportedSources> {
	return invoke<ExportedSources>("sources_export");
}

/** F88 *Save as file*: writes the list to the `.json` path picked in the save dialog. */
export function sourcesExportSave(path: string, data: ExportedSources): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("sources_export_save", { path, data });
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

/** F87: a followed title that uses the source being moved from, and whether a search on the other one finds it. */
export type TitleMatch = { seriesId: number; title: string; found: boolean };

/** Searches the target for each title (`sources.timeout` each): the dialog's *Found on* / *Not found on*. */
export function sourcesMatchTitles(mode: Mode, from: string, to: string): Promise<Array<TitleMatch>> {
	return invoke<Array<TitleMatch>>("sources_match_titles", { mode, from, to });
}

export type MoveTitlesResult = { moved: number; skipped: Array<number> };

/** Rewrites the titles' follow rules to ask `to` where they asked `from`; nothing downloaded changes. */
export function sourcesMoveTitles(mode: Mode, from: string, to: string, seriesIds: ReadonlyArray<number>): Promise<MoveTitlesResult> {
	return invoke<MoveTitlesResult>("sources_move_titles", { mode, from, to, seriesIds: [...seriesIds] });
}

/** §4a: what a picked or dropped file is. */
export type InstallKind = "package" | "manifest" | "list" | "index";

/** One source in the file. `blocked`: `wasm` (needs a later Enten), `needs_repo`, `missing`, `dropped`, `key_changed` (signed by another key than the pinned one), `unsigned_now` (installed signed, this copy is not). */
export type InstallEntry = {
	id: string;
	name: string;
	mode: string;
	lang: string;
	type: string;
	/** 1 reads a feed or a page; 2 runs sandboxed code. */
	tier: 1 | 2;
	hosts: Array<string>;
	nsfw: boolean;
	version: string | null;
	installed: boolean;
	installedVersion: string | null;
	blocked: "wasm" | "needs_repo" | "missing" | "dropped" | "key_changed" | "unsigned_now" | null;
};

/** `warnings`: `unsigned` (installing needs `acceptUnsigned`), `wasm`, `dropped_index`. */
export type InstallPreview = {
	kind: InstallKind;
	name: string | null;
	signed: boolean;
	/** Fingerprint, `xxxx xxxx xxxx xxxx`. */
	signer: string | null;
	entries: Array<InstallEntry>;
	warnings: Array<"unsigned" | "wasm" | "dropped_index">;
};

/** §4a: reads a manifest, a `.enten`, a shared list or a repository index. Installs nothing, contacts nothing. */
export function sourcesReadFile(path: string): Promise<InstallPreview> {
	return invoke<InstallPreview>("sources_read_file", { path });
}

/** §4a: installs the picked sources of that file (Tier 1 only). */
export function sourcesInstallPackage(path: string, pick: ReadonlyArray<string>, acceptUnsigned: boolean): Promise<Array<Source>> {
	return invoke<Array<Source>>("sources_install_package", { path, pick: [...pick], acceptUnsigned });
}

/** F85: an installed source whose repository's stored index lists another version, once per mode it serves. */
export type PendingUpdate = { mode: Mode; id: string; from: string; to: string };

/** Reads the stored indexes only: call `reposRefresh` first to fetch them. */
export function reposCheckUpdates(): Promise<Array<PendingUpdate>> {
	return invoke<Array<PendingUpdate>>("repos_check_updates");
}

export function reposSetAutoUpdate(url: string, auto: boolean): Promise<Repo> {
	return invoke<Repo>("repos_set_auto_update", { url, auto });
}

export function sourcesTest(url: string, type: SourcesFeedType, apiKey?: string): Promise<SourcesTestResult>;
export function sourcesTest(args: { sourceId: string }): Promise<SourcesTestResult>;
export function sourcesTest(urlOrArgs: string | { sourceId: string }, type?: SourcesFeedType, apiKey?: string): Promise<SourcesTestResult> {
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

export function sourcesPermissions(id: string): Promise<SourcePermissions> {
	return invoke<SourcePermissions>("sources_permissions", { id });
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

/** F85 *Update all*: what came of the mode's pending updates; the ids are the sources left as they were. */
export type UpdateAllResult = {
	updated: number;
	/** The new version may reach a site the installed one could not: it waits in Available. */
	waitingForApproval: Array<string>;
	/** Not fetched, or the manifest did not match its repository's index. */
	failed: Array<string>;
};

export function sourcesUpdateAll(mode: Mode): Promise<UpdateAllResult> {
	return invoke<UpdateAllResult>("sources_update_all", { mode });
}

/** An installed source whose repository lists a later version: Available's *Updates*. */
export function hasNewerVersion(plugin: AvailablePlugin): boolean {
	return plugin.update;
}

export function sourcesRemove(id: string): Promise<{ ok: true }> {
	return invoke<{ ok: true }>("sources_remove", { id });
}

/** `untilItAnswers` rests it only until the schedule finds it answering again. */
export function sourcesSetEnabled(id: string, enabled: boolean, untilItAnswers = false): Promise<Source> {
	return invoke<Source>("sources_set_enabled", { id, enabled, untilItAnswers });
}

/** Gives a source its key (`SourceKey.key`), or takes it away with an empty `value`. */
export function sourcesSetKey(id: string, key: string, value: string): Promise<Source> {
	return invoke<Source>("sources_set_key", { id, key, value });
}

export function sourcesReorder(mode: Mode, ids: Array<string>): Promise<Array<Source>> {
	return invoke<Array<Source>>("sources_reorder", { mode, ids });
}

/** The keys of both modes at once, for reading everything again. One mode's own key is on its options. */
export const SOURCES_KEYS = {
	list: ["sources"],
	health: ["sources-health"],
	available: ["sources-available"],
	repos: ["repos"],
} as const;

export function sourcesListOptions(mode: Mode) {
	return queryOptions({ queryKey: [...SOURCES_KEYS.list, mode] as const, queryFn: () => sourcesList(mode) });
}

/**
 * Every installed source, ineligible 18+ ones too: for the Sources page only.
 *
 * Trap: its key starts with `sourcesListOptions`' key, so invalidating that one refreshes both.
 */
export function sourcesPageOptions(mode: Mode) {
	return queryOptions({ queryKey: [...SOURCES_KEYS.list, mode, "all"] as const, queryFn: () => sourcesList(mode, true) });
}

export function sourcesHealthOptions(mode: Mode) {
	return queryOptions({
		queryKey: [...SOURCES_KEYS.health, mode] as const,
		queryFn: () => sourcesHealth(mode),
	});
}

export function sourcesPrefsOptions(id: string) {
	return queryOptions({
		queryKey: ["sources-prefs", id] as const,
		queryFn: () => sourcesGetPrefs(id),
	});
}

export function sourcesPermissionsOptions(id: string) {
	return queryOptions({
		queryKey: ["sources-permissions", id] as const,
		queryFn: () => sourcesPermissions(id),
	});
}

export function sourcesAvailableOptions(mode: Mode) {
	return queryOptions({
		queryKey: [...SOURCES_KEYS.available, mode] as const,
		queryFn: () => sourcesAvailable(mode),
	});
}

export function reposListOptions() {
	return queryOptions({ queryKey: SOURCES_KEYS.repos, queryFn: () => reposList() });
}
