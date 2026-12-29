import type { IntlState } from "@/utils/i18n/types.ts";
import type { SeriesPart } from "@/api/Library/index.ts";

const KNOWN: ReadonlySet<string> = new Set(["same_series", "joined_already", "split_already", "numbers_taken", "nothing_there"]);

/** Why two series cannot be put together or split, in the user's words. `null` for an error that says it itself. */
export function partError(code: string | null | undefined, t: IntlState["t"]): string | null {
	return code && KNOWN.has(code) ? t(`series.part.error.${code}`) : null;
}

/**
 * What a part is, in one sentence: "Episodes 13 to 24 are Second season".
 *
 * @example
 * ```ts
 * partText(part, 24, t);
 * ```
 */
export function partText({ kind, way, unit, first, last, there, title }: SeriesPart, end: number | null, t: IntlState["t"]): string {
	if (kind === "merge" && way === "out") return t("series.part.inside", { unit, from: there, name: title });
	const to = last ?? end;
	return t(way === "into" ? "series.part.from" : "series.part.moved", { unit, first, last: to !== null && to > first ? to : "none", name: title });
}
