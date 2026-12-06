import type { SourceEntry, SourceTone, SourcesSummary } from "./types.ts";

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
