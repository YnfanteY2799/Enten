import type { ReaderNext } from "@/api/Reader/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

/** "1–3, 7" */
export function rangesText(numbers: ReadonlyArray<number>): string {
	const runs: Array<[number, number]> = [];
	for (const number of numbers) {
		const last = runs[runs.length - 1];
		if (last && number === last[1] + 1) last[1] = number;
		else runs.push([number, number]);
	}
	return runs.map(([from, to]) => (from === to ? String(from) : `${String(from)}–${String(to)}`)).join(", ");
}

/** "Chapter 12", or "Chapters 12–14" for a file that has more than one. */
export function bookLabel({ kind, number, to }: Pick<ReaderNext, "kind" | "number" | "to">, t: IntlState["t"]): string {
	if (to === null || to <= number) return t("series.unit", { kind, n: number });
	return t("reader.units", { kind, list: `${String(number)}–${String(to)}` });
}

/** "Page 6 of 21", "Pages 6–7 of 21". */
export function pagesText(shown: ReadonlyArray<number>, count: number, t: IntlState["t"]): string {
	const first = (shown[0] ?? 0) + 1;
	const last = (shown[shown.length - 1] ?? 0) + 1;
	return first === last ? t("reader.at", { n: first, count }) : t("reader.at.two", { from: first, to: last, count });
}

/** Said out loud and shown at the bottom: which way it goes. */
export function wayKey(webtoon: boolean, rtl: boolean): "down" | "rtl" | "ltr" {
	if (webtoon) return "down";
	return rtl ? "rtl" : "ltr";
}
