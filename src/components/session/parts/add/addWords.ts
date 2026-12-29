import { unitLabel } from "@/components/pages/Series/utils/words.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { AddGroup } from "@/api/Library/index.ts";

/** "1–12, 14 and 20". Halves (12.5) stand alone. */
function ranges(numbers: ReadonlyArray<number>, intl: IntlState["intl"]): string {
	const runs: Array<[from: number, to: number]> = [];
	for (const number of [...new Set(numbers)].sort((a, b) => a - b)) {
		const last = runs[runs.length - 1];
		if (last && number === last[1] + 1) last[1] = number;
		else runs.push([number, number]);
	}
	return intl.formatList(
		runs.map(([from, to]) => (from === to ? String(from) : to === from + 1 ? `${from}, ${to}` : `${from}–${to}`)),
		{ type: "unit" },
	);
}

/** "Episodes 1–12, 14". Empty when the names say no number. */
export function unitsText(units: AddGroup["units"], { t, intl }: Pick<IntlState, "t" | "intl">): string {
	const kinds = [...new Set(units.map(({ kind }) => kind))];
	return kinds
		.map((kind) => {
			const own = units.filter((unit) => unit.kind === kind);
			return own.length === 1 && own[0]
				? unitLabel(own[0], t)
				: t("library.add.units", {
						kind,
						list: ranges(
							own.map(({ number }) => number),
							intl,
						),
					});
		})
		.join(" · ");
}

/** The last part of a path, whichever way its slashes lean. */
export const nameOf = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
