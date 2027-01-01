import { ANY, TRUSTED, type GroupWait, type ReleasePrefs, type RuleDecision } from "@/api/Rules/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { UnitKind } from "@/api/Library/index.ts";
import type { Mode } from "@/types/common.ts";

type T = IntlState["t"];

/** How many groups a sentence names. */
const NAMED = 3;
const HOUR = 60;
const DAY = 24 * HOUR;

/** "30 min", "6 h", "2 days". */
export function waitText(minutes: number, t: T): string {
	if (minutes <= 0) return t("rules.wait.none");
	if (minutes % DAY === 0) return t("rules.wait.days", { n: minutes / DAY });
	if (minutes % HOUR === 0) return t("rules.wait.hours", { n: minutes / HOUR });
	return t("rules.wait.minutes", { n: minutes });
}

/** The name of a group as the list has it. */
export function groupName(name: string, t: T): string {
	if (name === ANY) return t("rules.group.any");
	return name === TRUSTED ? t("rules.group.trusted") : name;
}

function groupsText(groups: ReadonlyArray<GroupWait>, t: T): string {
	if (groups.length === 0) return t("rules.say.anyone");
	const parts = groups.slice(0, NAMED).map(({ name, afterMin }) => {
		const who = name === ANY ? t("rules.say.any") : name === TRUSTED ? t("rules.say.trusted") : name;
		return afterMin > 0 ? t("rules.say.after", { who, wait: waitText(afterMin, t) }) : who;
	});
	const all = groups.length > NAMED ? [...parts, t("rules.say.others")] : parts;
	return all.join(t("rules.say.or"));
}

/**
 * A rule as one sentence: "When episode 29 comes out, take SubsPlease in 1080p."
 *
 * @param want What counts in the end (`effective`).
 */
export function ruleText(want: ReleasePrefs, mode: Mode, next: { kind: UnitKind; number: number | null } | null, t: T): string {
	const { resolution, groups } = want;
	return t("rules.say", {
		next: next && next.number !== null ? t("rules.say.unit", { kind: next.kind, n: next.number }) : t("rules.say.new", { mode }),
		who: groupsText(groups, t),
		how: resolution && resolution !== "any" ? t("rules.say.in", { quality: resolution, mode }) : "",
	});
}

/** Why, in words. A code this version has no words for is shown as it is, not hidden. */
export function whyText({ reason, decision, until, group, origin }: RuleDecision, { t, intl }: Pick<IntlState, "t" | "intl">): string {
	if (decision === "wait" && until !== null) return t("rules.why.until", { when: momentText(until, intl) });
	// What no rule took was not asked for by one.
	const id = reason === "match" && origin !== "rule" ? `rules.why.match_${origin}` : `rules.why.${reason}`;
	return id in intl.messages ? t(id, { group: group ?? t("rules.noGroup") }) : reason;
}

/** "19:30" today, else "Fri 19:30" within a week, else "14 Nov 19:30". */
export function momentText(at: number, intl: IntlState["intl"]): string {
	const time = { hour: "2-digit", minute: "2-digit" } as const;
	if (new Date(at).toDateString() === new Date().toDateString()) return intl.formatDate(at, time);
	const near = Math.abs(at - Date.now()) < 6 * 86_400_000;
	return intl.formatDate(at, near ? { weekday: "short", ...time } : { day: "numeric", month: "short", ...time });
}

/** What waits for the user: the newest word on an episode or chapter is a question. `log` is newest first. */
export function openAsks(log: ReadonlyArray<RuleDecision>): Array<RuleDecision> {
	return newest(log).filter(({ decision }) => decision === "ask");
}

/** What was wanted and could not be fetched because the disk is too full. Said once, so another release that is left out later changes nothing. */
export function needSpace(log: ReadonlyArray<RuleDecision>): Array<RuleDecision> {
	return newest(log.filter(({ decision }) => decision !== "skip" && decision !== "seen")).filter(({ reason }) => reason === "no_space");
}

/** The newest decision of every episode and chapter. */
export function newest(log: ReadonlyArray<RuleDecision>): Array<RuleDecision> {
	const seen = new Set<string>();
	return log.filter(({ unit }) => {
		if (!unit) return false;
		const key = `${unit.kind} ${String(unit.number)}`;
		return seen.has(key) ? false : seen.add(key) !== undefined;
	});
}
