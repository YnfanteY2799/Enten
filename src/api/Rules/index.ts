import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { UnitKind } from "@/api/Library/index.ts";
import type { SeriesCard } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

/** Good from a trusted uploader, whoever made it. */
export const TRUSTED = "*trusted";
/** Good from anybody. */
export const ANY = "*any";

/** `afterMin`: how long after the first release of an episode or chapter this one is good enough. */
export type GroupWait = { name: string; afterMin: number };
export type RuleAudio = "any" | "dual" | "jp";
export type RuleBatches = "never" | "when_behind" | "prefer_finished";

/** What a release has to be. `null` or an empty list follows the defaults of the mode; the switches for better versions are always its own. */
export type ReleasePrefs = {
	mode: Mode;
	/** `null`: the defaults of the mode. */
	seriesId: number | null;
	groups: Array<GroupWait>;
	resolution: string | null;
	codecInclude: string | null;
	codecExclude: string | null;
	audio: RuleAudio | null;
	subLang: string | null;
	wordsIn: Array<string>;
	wordsOut: Array<string>;
	minSeeders: number | null;
	trustedOnly: boolean | null;
	batches: RuleBatches | null;
	upgradeV2: boolean;
	upgradeGroup: boolean;
	upgradeBd: boolean;
	upgradeWindowH: number;
	preferVolumes: boolean | null;
};

export type FollowRule = {
	seriesId: number;
	/** Off: it rests. */
	enabled: boolean;
	/** Beside the titles of the series, which always count. */
	names: Array<string>;
	/** Empty: every source that may be used automatically. */
	sourceIds: Array<string>;
	/** What to ask when those fail (F178). Kept, but not asked yet. */
	backupSourceIds: Array<string>;
	/** `null`: from now on. */
	startFrom: number | null;
	/** `null`: the defaults of the mode. */
	prefs: ReleasePrefs | null;
};

export type RuleDecision = {
	/** `null` in a dry run. */
	id: number | null;
	origin: "rule" | "group" | "prefetch";
	seriesId: number | null;
	unit: { kind: UnitKind; number: number } | null;
	title: string;
	group: string | null;
	sourceId: string | null;
	decision: "seen" | "grab" | "skip" | "upgrade" | "wait" | "ask" | "hold";
	/** A code: `rules.why.<reason>`. */
	reason: string;
	/** With `wait`: when this one is good enough, in Unix milliseconds. */
	until: number | null;
	publishedAt: number | null;
	at: number;
};

export type RuleRow = {
	series: SeriesCard;
	rule: FollowRule;
	next: { kind: UnitKind; number: number; at: number; about: boolean } | null;
	last: RuleDecision | null;
	onBackup: boolean;
};

/** `enten:rules`. `queued`: how many downloads this look added. `waiting`: how many wait for the user. */
export type RulesEvent = { mode: Mode; state: "looking" | "done"; queued: number; waiting: number };

/** Everything about rules is under this key, by mode. `enten:rules` makes it stale. */
export const RULES_KEY = "rules";

/** Answers with `null` when the series is not followed. */
export const ruleOptions = (mode: Mode, seriesId: number) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "rule", seriesId] as const,
		queryFn: () => invoke<FollowRule | null>("rules_get", { seriesId }),
	});

/** The newest 50 decisions, newest first. Fourteen days are kept. */
export const ruleLogOptions = (mode: Mode, seriesId: number) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "log", seriesId] as const,
		queryFn: () => rulesLog(mode, seriesId, null),
	});

/** Without a series: the defaults of the mode. */
export const releasePrefsOptions = (mode: Mode, seriesId: number | null) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "prefs", seriesId] as const,
		queryFn: () => invoke<ReleasePrefs>("release_prefs_get", { mode, seriesId }),
	});

/** `before`: the ID of the oldest one that is known. */
export function rulesLog(mode: Mode, seriesId: number | null, before: number | null): Promise<Array<RuleDecision>> {
	return invoke("rules_log", { mode, seriesId, before });
}

/** Also follows: the series joins the library when it is not there, and it is looked at right away. */
export function rulesSave(rule: FollowRule): Promise<FollowRule> {
	return invoke("rules_save", { rule });
}

/** Files and progress stay. */
export function rulesRemove(seriesId: number): Promise<void> {
	return invoke("rules_remove", { seriesId });
}

export function rulesRestore(seriesId: number): Promise<void> {
	return invoke("rules_restore", { seriesId });
}

/** What it would have done in the last 14 days. Downloads nothing. `no_source` when none answered. */
export function rulesDryRun(rule: FollowRule): Promise<Array<RuleDecision>> {
	return invoke("rules_dry_run", { rule });
}

/** The result comes as `enten:rules`. */
export function rulesRunNow(mode: Mode, seriesId: number | null): Promise<{ started: boolean }> {
	return invoke("rules_run_now", { mode, seriesId });
}

/** For what waits for the user. `release_gone`, `not_taken` and `disk_reserve` leave it waiting. */
export function rulesAnswer(decisionId: number, take: boolean): Promise<void> {
	return invoke("rules_answer", { decisionId, take });
}

export function releasePrefsSave(prefs: ReleasePrefs): Promise<ReleasePrefs> {
	return invoke("release_prefs_save", { prefs });
}
