import { demoParse, formatUnitTag } from "@/components/pages/Search/utils/index.ts";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { parseTitle } from "@/api/Parse/index.ts";

import type { ReleaseName } from "./queueOrder.ts";
import type { IntlState } from "@/utils/i18n/types.ts";
import type { Mode } from "@/types/common.ts";

const NO_NAMES: Record<string, ReleaseName> = {};

async function readName(raw: string, mode: Mode, t: IntlState["t"]): Promise<[string, ReleaseName]> {
	try {
		const parsed = isTauriRuntime() ? await parseTitle(raw, mode) : demoParse(raw, mode);
		return [raw, { series: parsed.title.trim() || raw, unit: formatUnitTag(parsed, mode, t) }];
	} catch {
		// A name that does not parse is shown as it is.
		return [raw, { series: raw, unit: null }];
	}
}

/**
 * Series and episode (or chapter) for each torrent name, by the raw name. Until a name is read it has no entry, so fall back to the raw one.
 *
 * @example
 * ```ts
 * const names = useReleaseNames(rawNames, mode);
 * names["[SubsPlease] Dandadan - 19 (1080p)"]; // { series: "Dandadan", unit: "E19" }
 * ```
 */
export default function useReleaseNames(rawNames: ReadonlyArray<string>, mode: Mode): Record<string, ReleaseName> {
	// Hooks
	const { t, locale } = useIntl();
	const { data } = useQuery({
		staleTime: Number.POSITIVE_INFINITY,
		placeholderData: keepPreviousData,
		queryKey: ["release-names", mode, locale, rawNames],
		queryFn: async (): Promise<Record<string, ReleaseName>> => Object.fromEntries(await Promise.all(rawNames.map((raw) => readName(raw, mode, t)))),
	});

	return data ?? NO_NAMES;
}
