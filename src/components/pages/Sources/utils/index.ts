import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";

import type { Variants } from "motion/react";

// Types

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

// Constants

/**
 * Page entrance: each block rises 12 px and fades in, 50 ms apart.
 * Opacity and y only. A filter blur would leave `filter: blur(0)` on the node and cut the status card's backdrop blur off from the hero behind it.
 */
export const PAGE_HOST: Variants = { hidden: {}, visible: { transition: { staggerChildren: 0.05, delayChildren: 0.03 } } };

export const PAGE_ITEM: Variants = {
	hidden: { opacity: 0, y: 12 },
	visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: MOTION_EASE_OUT } },
};

const NUMBER_WORDS: ReadonlyArray<string> = [
	"No",
	"One",
	"Two",
	"Three",
	"Four",
	"Five",
	"Six",
	"Seven",
	"Eight",
	"Nine",
	"Ten",
	"Eleven",
	"Twelve",
	"Thirteen",
	"Fourteen",
	"Fifteen",
	"Sixteen",
	"Seventeen",
	"Eighteen",
	"Nineteen",
	"Twenty",
];

// Functions

/** "Four", "No". Past twenty the page falls back to digits. */
export function numberWord(count: number): string {
	return NUMBER_WORDS[count] ?? String(count);
}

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

/** The eyebrow over the hero sentence: "Four on · one resting". */
export function heroEyebrow(summary: SourcesSummary): string {
	return summary.total === 0 ? "Where releases come from" : `${numberWord(summary.on)} on · ${numberWord(summary.resting).toLowerCase()} resting`;
}

/** The accented end of the hero sentence once at least one source is on. Failing outranks slow. */
export function statusTail(summary: SourcesSummary): string {
	if (summary.failing > 0) return `${numberWord(summary.failing).toLowerCase()} not answering.`;
	if (summary.slow > 0) return `${numberWord(summary.slow).toLowerCase()} slow today.`;
	return "all answering.";
}
