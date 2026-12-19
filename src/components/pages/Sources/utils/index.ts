import type { Source } from "@/api/Sources/index.ts";

// Types

/** Health as the Rust engine reports it (`Health` in `src-tauri/src/sources/types.rs`). */
export type SourceHealthState = "ok" | "slow" | "failing";

/** What a dot says: the health, or `off` when the user rested the source. */
export type SourceTone = SourceHealthState | "off";

/** Hero / status card only need id, name, enabled, health. */
export type SourceEntry = { id: string; name: string; enabled: boolean; health: SourceHealthState };

export type SourcesTab = "installed" | "available" | "repos";

/** `all` asks every source at once; `ordered` asks them one after the other and stops at the first hit. */
export type SearchAsks = "all" | "ordered";

export type InstalledFilter = "all" | "on" | "resting" | "look";

export type InstalledSort = "order" | "name" | "health";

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

export function sourceTone(source: SourceEntry): SourceTone {
	return source.enabled ? source.health : "off";
}

/** Two-letter monogram for the RC-13 source tile (letters/digits only). */
export function sourceMonogram(name: string): string {
	const chars = name.replace(/[^A-Za-z0-9\u00C0-\u024F]/g, "");
	if (chars.length >= 2) return chars.slice(0, 2);
	if (chars.length === 1) return `${chars}${chars}`;
	return "??";
}

export type SparkBar = { id: string; height: number };

const SPARK_LEN = 24;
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

/** Append one height onto a 24-bar history (newest last). */
export function appendSparkHistory(history: ReadonlyArray<number> | undefined, height: number): Array<number> {
	const base = history && history.length > 0 ? [...history] : Array<number>(SPARK_LEN).fill(0);
	base.push(height);
	return base.slice(-SPARK_LEN);
}

export function matchesSourceQuery(source: Source, query: string): boolean {
	const q = query.trim().toLowerCase();
	return !q ? true : source.name.toLowerCase().includes(q) || source.type.includes(q) || (source.repoUrl?.toLowerCase().includes(q) ?? false);
}

export function toSourceEntry(source: Source): SourceEntry {
	return { id: source.id, name: source.name, enabled: source.enabled, health: source.health };
}

export function needsALook(source: Source): boolean {
	return source.enabled && (source.health === "failing" || source.health === "slow");
}

export function filterInstalled(sources: ReadonlyArray<Source>, filter: InstalledFilter): Array<Source> {
	switch (filter) {
		case "on":
			return sources.filter((source) => source.enabled);
		case "resting":
			return sources.filter((source) => !source.enabled);
		case "look":
			return sources.filter(needsALook);
		default:
			return [...sources];
	}
}

const HEALTH_RANK: Record<SourceHealthState, number> = { failing: 0, slow: 1, ok: 2 };

export function sortInstalled(sources: ReadonlyArray<Source>, sort: InstalledSort): Array<Source> {
	const next = [...sources];
	switch (sort) {
		case "name":
			return next.sort((a, b) => a.name.localeCompare(b.name));
		case "health":
			return next.sort((a, b) => (a.enabled !== b.enabled ? (a.enabled ? -1 : 1) : HEALTH_RANK[a.health] - HEALTH_RANK[b.health] || a.priority - b.priority));
		default:
			return next.sort((a, b) => a.priority - b.priority);
	}
}

/** Best-effort text from a rejected `invoke`. */
export function ipcMessage(cause: unknown, fallback: string): string {
	if (typeof cause === "string" && cause) return cause;
	if (cause && typeof cause === "object" && "message" in cause) {
		const message = (cause as { message?: unknown }).message;
		if (typeof message === "string" && message) return message;
	}
	if (cause instanceof Error && cause.message) return cause.message;
	return fallback;
}

export function ipcCode(cause: unknown): string | null {
	if (cause && typeof cause === "object" && "code" in cause) {
		const code = (cause as { code?: unknown }).code;
		if (typeof code === "string") return code;
	}
	return null;
}

export function readSearchAsks(settings: unknown): SearchAsks {
	if (!settings || typeof settings !== "object") return "all";
	const sources = (settings as Record<string, unknown>).sources;
	if (!sources || typeof sources !== "object") return "all";
	const mode = (sources as Record<string, unknown>).searchMode;
	return mode === "ordered" ? "ordered" : "all";
}

export function parseSourcesTab(value: string | null): SourcesTab {
	return value === "available" || value === "repos" ? value : "installed";
}
