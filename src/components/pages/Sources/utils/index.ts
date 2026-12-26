import type { FailReason, Source, SourceHealthSnapshot, SourceHealthState } from "@/api/Sources/index.ts";
import type { MessageValues } from "@/utils/i18n/types.ts";

// Types

/** What a dot says: the health, or `off` when the user rested the source. */
export type SourceTone = SourceHealthState | "off";

/** Hero / status card only need id, name, enabled, health. */
export type SourceEntry = { id: string; name: string; enabled: boolean; health: SourceHealthState };

export type SourcesTab = "installed" | "available" | "repos";

/** `all` asks every source at once; `ordered` asks them one after the other and stops at the first hit. */
export type SearchAsks = "all" | "ordered";

export type InstalledFilter = "all" | "on" | "resting" | "look";

/** What the Add dialog makes: a feed, a Torznab indexer, or something from this computer. */
export type AddKind = "rss" | "torznab" | "local";

export type InstalledSort = "order" | "name" | "health" | "speed" | "found" | "brings";

export type SourcesSummary = {
	/** Enabled and not failing. */
	answering: number;
	resting: number;

	/** Enabled and failing. A rested source never counts as failing. */
	failing: number;
	total: number;

	/** Enabled and slow. */
	slow: number;

	/** Enabled sources. */
	on: number;
};

// Functions

/** Counts that drive the hero sentence and the status card. Pure, so every wording variant stays easy to check. */
export function summarize(sources: ReadonlyArray<SourceEntry>): SourcesSummary {
	const enabled = sources.filter((source) => source.enabled);
	const failing = enabled.filter((source) => source.health === "failing").length;
	const slow = enabled.filter((source) => source.health === "slow").length;
	return { total: sources.length, on: enabled.length, resting: sources.length - enabled.length, failing, slow, answering: enabled.length - failing };
}

export function sourceTone(source: SourceEntry & Partial<Pick<Source, "ineligible">>): SourceTone {
	return source.enabled && !source.ineligible ? source.health : "off";
}

/** Reading colours, the AA-checked pair from the source rows. */
export const READING_TONE: Record<SourceTone, string> = {
	ok: "text-foreground/85",
	slow: "text-amber-800 dark:text-amber-400",
	failing: "text-red-700 dark:text-red-400",
	off: "text-muted-foreground",
};

/** Searches compared with the others before a source can be said to add nothing: fewer could be chance. */
export const ADDS_NOTHING_AFTER = 10;

/**
 * Whether a switched-on source adds nothing: in at least `ADDS_NOTHING_AFTER` searches that another source answered too, it never had a
 * release the others did not (`searchesCompared` / `searchesAdded`, counted by the backend once a search is done).
 *
 * @example
 * ```ts
 * addsNothing({ enabled: true, searchesCompared: 14, searchesAdded: 0 }); // true
 * ```
 */
export function addsNothing(source: Pick<Source, "enabled" | "searchesCompared" | "searchesAdded">): boolean {
	return source.enabled && source.searchesCompared >= ADDS_NOTHING_AFTER && source.searchesAdded === 0;
}

/**
 * In what share of its compared searches a source had a release no other source had, 0 to 1; `null` while there are fewer than
 * `ADDS_NOTHING_AFTER` of them.
 *
 * @example
 * ```ts
 * broughtShare({ searchesCompared: 40, searchesAdded: 12 }); // 0.3
 * ```
 */
export function broughtShare(source: Pick<Source, "searchesCompared" | "searchesAdded">): number | null {
	return source.searchesCompared < ADDS_NOTHING_AFTER ? null : source.searchesAdded / source.searchesCompared;
}

/** How a source's kind is written on its chip. */
export const SOURCE_TYPE_LABEL: Readonly<Record<Source["type"], string>> = { rss: "RSS", torznab: "Torznab", json: "JSON", html: "HTML", wasm: "WASM" };

export type SparkBar = { id: string; height: number };

/** Bars in the sheet's spark: the checks a source is judged on. */
const SPARK_LEN = 24;
/** Checks the backend keeps per source (`RING` in `sources/health.rs`): the lanes draw them all. */
export const HEALTH_RING = 96;
/** The newest checks a source is judged on and its figures count (`RECENT`): one day at the default hourly check. */
export const RECENT_CHECKS = 24;
/** Match `sources/health.rs` spark mapping. */
const SPARK_LATENCY_CAP_MS = 2_000;
const SPARK_OK_FLOOR = 0.12;

/**
 * Map `sources_health` history (0 = no answer, newest last) to 24 spark bars.
 * Missing history pads with zeros on the left.
 */
export function sourceSparkBars(id: string, history: ReadonlyArray<number> | undefined): Array<SparkBar> {
	const trimmed = (history ?? []).slice(-SPARK_LEN);
	const pad = SPARK_LEN - trimmed.length;
	const heights = pad > 0 ? [...Array<number>(pad).fill(0), ...trimmed] : trimmed;
	return heights.map((height, i) => ({
		id: `${id}:${i}`,
		height: Math.min(1, Math.max(0, height)),
	}));
}

/** One check → spark height (0 = fail). Same curve as the Rust ring. */
export function sparkHeightFromCheck(ok: boolean, latencyMs: number | null | undefined): number {
	if (!ok) return 0;
	const ms = Math.min(latencyMs ?? 0, SPARK_LATENCY_CAP_MS);
	return Math.min(1, Math.max(SPARK_OK_FLOOR, (SPARK_LATENCY_CAP_MS - ms) / SPARK_LATENCY_CAP_MS));
}

/** Optimistic row health from the latest check until `sources_list` refetches. */
export function softHealthFromCheck(ok: boolean, latencyMs: number | null | undefined): SourceHealthState {
	if (!ok) return "failing";
	return (latencyMs ?? 0) >= 600 ? "slow" : "ok";
}

/** Append one height onto the stored history (newest last), as long as the backend keeps it. */
export function appendSparkHistory(history: ReadonlyArray<number> | undefined, height: number): Array<number> {
	const base = history && history.length > 0 ? [...history] : Array<number>(HEALTH_RING).fill(0);
	base.push(height);
	return base.slice(-HEALTH_RING);
}

export function matchesSourceQuery(source: Source, query: string): boolean {
	const q = query.trim().toLowerCase();
	return !q
		? true
		: source.name.toLowerCase().includes(q) ||
				source.type.includes(q) ||
				source.lang.toLowerCase() === q ||
				(source.repoUrl?.toLowerCase().includes(q) ?? false);
}

export function toSourceEntry(source: Source): SourceEntry {
	return { id: source.id, name: source.name, enabled: source.enabled, health: source.health };
}

/** Whether Search asks it: switched on, and not kept out by the 18+ filter. */
export function isAsked(source: Pick<Source, "enabled" | "ineligible">): boolean {
	return source.enabled && !source.ineligible;
}

export function needsALook(source: Source): boolean {
	return isAsked(source) && (source.health === "failing" || source.health === "slow" || lacksKey(source));
}

/** It cannot work before the user gives it a key: one that came in a shared list, without its key. */
export function lacksKey(source: Pick<Source, "keys">): boolean {
	return (source.keys ?? []).some((key) => key.required && !key.set);
}

export function filterInstalled(sources: ReadonlyArray<Source>, filter: InstalledFilter): Array<Source> {
	switch (filter) {
		case "on":
			return sources.filter(isAsked);
		case "resting":
			return sources.filter((source) => !isAsked(source));
		case "look":
			return sources.filter(needsALook);
		default:
			return [...sources];
	}
}

const HEALTH_RANK: Record<SourceHealthState, number> = { failing: 0, slow: 1, ok: 2 };

/**
 * The Installed list in the chosen order. *Speed* puts the fastest typical answer first (`medianMs`); a rested source, and one that never
 * answered, go last, each in the user's order. *Most found* puts the source that found the most of your downloads first, *Brings the most*
 * the one that most often had something no other source had (`broughtShare`; too few searches to tell goes last).
 */
export function sortInstalled(
	sources: ReadonlyArray<Source>,
	sort: InstalledSort,
	healthById: Readonly<Record<string, SourceHealthSnapshot>> = {},
): Array<Source> {
	const next = [...sources];
	switch (sort) {
		case "speed": {
			// One not answering has no speed now, whatever its old answers were.
			const speed = (source: Source): number =>
				source.health === "failing" ? Number.POSITIVE_INFINITY : (healthById[source.id]?.medianMs ?? Number.POSITIVE_INFINITY);
			return next.sort((a, b) => (isAsked(a) !== isAsked(b) ? (isAsked(a) ? -1 : 1) : speed(a) - speed(b) || a.priority - b.priority));
		}
		case "found":
			return next.sort((a, b) => b.foundCount - a.foundCount || a.priority - b.priority);
		case "brings":
			return next.sort((a, b) => (broughtShare(b) ?? -1) - (broughtShare(a) ?? -1) || a.priority - b.priority);
		case "name":
			return next.sort((a, b) => a.name.localeCompare(b.name));
		case "health":
			return next.sort((a, b) =>
				isAsked(a) !== isAsked(b) ? (isAsked(a) ? -1 : 1) : HEALTH_RANK[a.health] - HEALTH_RANK[b.health] || a.priority - b.priority,
			);
		default:
			return next.sort((a, b) => a.priority - b.priority);
	}
}

/**
 * An answer time at a glance: "310 ms" under a second, "1.1 s" from there, so a slow source never reads as falsely exact.
 *
 * @example
 * ```ts
 * latencyText(1081, t); // "1.1 s"
 * ```
 */
export function latencyText(ms: number, t: (id: string, values?: MessageValues) => string): string {
	return ms < 1000 ? t("sources.lanes.ms", { ms: Math.round(ms) }) : t("sources.lanes.s", { s: Math.round(ms / 100) / 10 });
}

/**
 * A failed check in plain words (F83), from the kind `sources/fail.rs` gave it: "timed out after 8 s", "the server
 * answered 403". Without a kind (a check that never reached the backend) the raw text stands in.
 *
 * @example
 * ```ts
 * failWords({ kind: "http", status: 403 }, "HTTP 403 Forbidden for https://…", t); // "the server answered 403"
 * ```
 */
export function failWords(
	reason: FailReason | null | undefined,
	raw: string | null | undefined,
	t: (id: string, values?: MessageValues) => string,
): string | null {
	if (!reason) return raw?.trim() || null;
	if (reason.kind === "timeout") return reason.seconds ? t("sources.fail.timeout", { seconds: reason.seconds }) : t("sources.fail.timeoutBare");
	if (reason.kind === "http") return t("sources.fail.http", { status: reason.status ?? "" });
	return t(`sources.fail.${reason.kind}`);
}

/** `text` with its first letter capitalised, for plain words that stand as a line of their own. */
export function sentenceStart(text: string, locale: string): string {
	return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** When a source was last checked, in a few words: "just now", "4m ago", "not yet". `checkedAt` is in seconds; 0 means never. */
export function checkedWhen(checkedAt: number | undefined, t: (id: string, values?: MessageValues) => string): string {
	if (!checkedAt || checkedAt <= 0) return t("sources.hero.check.never");
	const ageSec = Math.max(0, Math.floor(Date.now() / 1000) - checkedAt);
	if (ageSec < 90) return t("sources.hero.check.justNow");
	if (ageSec < 3600) return t("sources.sheet.status.checkedMins", { n: Math.max(1, Math.round(ageSec / 60)) });
	if (ageSec < 86400) return t("sources.sheet.status.checkedHours", { n: Math.max(1, Math.round(ageSec / 3600)) });
	return t("sources.sheet.status.checkedDays", { n: Math.max(1, Math.round(ageSec / 86400)) });
}

/** The Installed chip from `?filter=`; anything unknown is *All*. */
export function parseInstalledFilter(value: string | null): InstalledFilter {
	return value === "on" || value === "resting" || value === "look" ? value : "all";
}

export function parseSourcesTab(value: string | null): SourcesTab {
	return value === "available" || value === "repos" ? value : "installed";
}

/** `&share=`: which side Share opens on; `null` keeps it closed. */
export function parseShareTab(value: string | null): "export" | "import" | null {
	return value === "export" || value === "import" ? value : null;
}

/** `&kind=` with `&add=1`; anything else leaves the dialog's own first kind. */
export function parseAddKind(value: string | null): AddKind | undefined {
	return value === "rss" || value === "torznab" || value === "local" ? value : undefined;
}

/**
 * A source's language as a short pill: `EN`, `ES-419`. `null` for `multi` or none, which the caller words itself.
 *
 * @example `languagePill("es-419") === "ES-419"`
 */
export function languagePill(lang: string): string | null {
	return !lang || lang === "multi" ? null : lang.toUpperCase();
}

/**
 * A source's language in words, in the app's language: *English*, *Latin American Spanish*. `null` for `multi` or none.
 *
 * @example `languageName("ja", "en") === "Japanese"`
 */
export function languageName(lang: string, locale: string): string | null {
	if (!lang || lang === "multi") return null;
	try {
		return new Intl.DisplayNames([locale], { type: "language" }).of(lang) ?? lang;
	} catch {
		return lang;
	}
}
