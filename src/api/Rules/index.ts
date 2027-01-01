import { queryOptions } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";

import type { UnitKind } from "@/api/Library/index.ts";
import type { PersonKind } from "@/api/People/index.ts";
import type { AnimeSeason, SeriesCard, SeriesRef } from "@/api/Search/index.ts";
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
	/** What to ask while none of those answers (F178). Empty when `sourceIds` is. */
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

/** What comes next. `number` is `null` when the tracker knows when, and not which one. `about`: worked out, and said by nobody. */
export type NextOut = { kind: UnitKind; number: number | null; at: number; about: boolean };

/** `waiting`: it is out, and the rule has not taken a release of it yet. */
export type UnitState = "expected" | "waiting" | "downloading" | "ready";

/** `followed`: by a rule that is on. */
export type CalendarItem = { series: SeriesCard; next: NextOut; state: UnitState; followed: boolean };

export type RadarItem = { kind: "expected"; item: CalendarItem } | { kind: "out"; decision: RuleDecision; series: SeriesCard | null };
export type RadarOut = Extract<RadarItem, { kind: "out" }>;

export type FollowingOverview = {
	/** The first one that did not come yet. An `about` one that is late has the time it was asked at. */
	next: CalendarItem | null;
	/** Monday to Sunday, of what is followed. */
	week: Array<CalendarItem>;
	/** What came out since *Mark as seen*. */
	fresh: Array<RadarOut>;
	waiting: Array<RuleDecision>;
	lastLookAt: number | null;
	nextLookAt: number | null;
};

/** `all` adds the series of the season that are not the user's. */
export type CalendarList = "mine" | "plan" | "all";

/** The episodes or chapters of a series that a source had, as far as a rule saw them or one was downloaded. */
export type SeriesFound = { seriesId: number; numbers: Array<number> };

/** How long after the broadcast a group has an episode out (F77), in minutes. `last`: at most 8 episodes, the newest last. */
export type GroupDelay = { name: string; medianMin: number; last: Array<number>; seriesIds: Array<number> };

/** What the user says of a series of a coming season (F74). */
export type SeasonChoice = "keep" | "maybe" | "skip";
export type SeasonPick = { seriesRef: SeriesRef; pick: SeasonChoice };

export type RuleRow = {
	series: SeriesCard;
	rule: FollowRule;
	next: NextOut | null;
	last: RuleDecision | null;
	onBackup: boolean;
};

/** A group whose releases are in the Radar, and fetched where the user said so (F25). */
export type FollowedGroup = {
	id: number;
	mode: Mode;
	name: string;
	/** Takes them for the series in the library. */
	download: boolean;
	/** Also takes series that are not in the library. Counts only with `download`. */
	newSeries: boolean;
	/** Its newest release of the last two weeks. */
	lastDropAt: number | null;
};

/** What is left out stays as it is. */
export type GroupChange = { follow: boolean; download?: boolean; newSeries?: boolean };

/** A studio, an author or a voice whose new works are told (F149). */
export type PersonFollow = {
	id: number;
	name: string;
	nameNative: string | null;
	kind: PersonKind;
	/** A notification for each new work. */
	alerts: boolean;
	/** How many series of the library they are in. */
	inLibrary: number;
	followedAt: number;
	/** New since the user followed them, or since they said they saw it. */
	fresh: Array<SeriesCard>;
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

/** Every series that is followed, by name. */
export const rulesListOptions = (mode: Mode) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "list"] as const,
		queryFn: () => invoke<Array<RuleRow>>("rules_list", { mode }),
	});

export const followingOverviewOptions = (mode: Mode) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "overview"] as const,
		queryFn: () => invoke<FollowingOverview>("following_overview", { mode }),
	});

/** What comes out between two times, in Unix milliseconds. At most two months. *All* asks the main tracker, which can fail. */
export const calendarListOptions = (mode: Mode, from: number, to: number, list: CalendarList) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "calendar", list, from, to] as const,
		queryFn: () => invoke<Array<CalendarItem>>("calendar_list", { mode, from, to, list }),
		retry: false,
	});

export const calendarFoundOptions = (mode: Mode) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "found"] as const,
		queryFn: () => invoke<Array<SeriesFound>>("calendar_found", { mode }),
	});

/** The fastest group first. Anime only, and only what rules saw: nobody else says when an episode was on. */
export const releaseDelaysOptions = queryOptions({
	queryKey: [RULES_KEY, "anime", "delays"] as const,
	queryFn: () => invoke<Array<GroupDelay>>("release_delays"),
});

/** In the order they were made. */
export const seasonPicksOptions = (season: AnimeSeason, year: number) =>
	queryOptions({
		queryKey: [RULES_KEY, "anime", "picks", year, season] as const,
		queryFn: () => invoke<Array<SeasonPick>>("season_picks", { season, year }),
	});

/** `null` takes it back. */
export function seasonPickSet(season: AnimeSeason, year: number, seriesRef: SeriesRef, pick: SeasonChoice | null): Promise<void> {
	return invoke("season_pick_set", { season, year, seriesRef, pick });
}

export const groupsFollowedOptions = (mode: Mode) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "groups"] as const,
		queryFn: () => invoke<ReadonlyArray<FollowedGroup>>("groups_followed", { mode }),
	});

/** Answers with all of them. A new one is looked at right away. */
export function groupFollowSet(mode: Mode, name: string, change: GroupChange): Promise<ReadonlyArray<FollowedGroup>> {
	return invoke("group_follow_set", { mode, name, ...change });
}

export const peopleFollowsOptions = (mode: Mode) =>
	queryOptions({
		queryKey: [RULES_KEY, mode, "people"] as const,
		queryFn: () => invoke<ReadonlyArray<PersonFollow>>("people_follows", { mode }),
	});

/** `seen`: the new works are no news any more. Errors: `needs_anilist`, and `not_found` for a character. */
export function peopleFollowSet(id: number, change: { on: boolean; alerts?: boolean; seen?: boolean }): Promise<null> {
	return invoke("people_follow_set", { id, ...change });
}

/** What came out until now is not new any more. */
export function followingSeen(mode: Mode): Promise<void> {
	return invoke("following_seen", { mode });
}

/** What is expected in the next 14 days, with the first page, then what came out in the last 14: 50 at a time, before the decision with that ID. */
export function radarList(mode: Mode, before: number | null): Promise<Array<RadarItem>> {
	return invoke("radar_list", { mode, before });
}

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
