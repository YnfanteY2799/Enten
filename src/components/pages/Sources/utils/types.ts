/** Health as the Rust engine reports it (`Health` in `src-tauri/src/sources/types.rs`). */
export type SourceHealthState = "ok" | "slow" | "failing";

/** What a dot says: the health, or `off` when the user rested the source. */
export type SourceTone = SourceHealthState | "off";

/** Block 1 only counts and names sources, so this is the smallest slice of a source. Later blocks widen it. */
export type SourceEntry = { id: string; name: string; enabled: boolean; health: SourceHealthState };

export type SourcesTab = "installed" | "available" | "repos";

/** `all` asks every source at once; `ordered` asks them one after the other and stops at the first hit. */
export type SearchAsks = "all" | "ordered";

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
