import { parseTitle, type ParsedRelease } from "@/api/Parse/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useState } from "react";
import { demoParse, hitKey } from "./index.ts";

import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

async function parseHits(items: ReadonlyArray<SearchHit>, mode: Mode): Promise<Record<string, ParsedRelease>> {
	const parsed: Record<string, ParsedRelease> = {};
	await Promise.all(
		items.map(async (hit, index) => {
			try {
				parsed[hitKey(hit, index)] = await parseTitle(hit.title, mode);
			} catch {
				/* a title that does not parse shows its raw name */
			}
		}),
	);
	return parsed;
}

function demoParseHits(items: ReadonlyArray<SearchHit>, mode: Mode): Record<string, ParsedRelease> {
	return Object.fromEntries(items.map((hit, index) => [hitKey(hit, index), demoParse(hit.title, mode)]));
}

/**
 * Parsed release info for each search hit, by `hitKey`. Keeps the previous set until the next one is ready.
 *
 * @example
 * ```ts
 * const parsedByKey = useParsedTitles(items, mode);
 * ```
 */
export default function useParsedTitles(items: ReadonlyArray<SearchHit>, mode: Mode): Record<string, ParsedRelease> {
	// State
	const [parsedByKey, setParsedByKey] = useState<Record<string, ParsedRelease>>({});

	// Effects
	useEffect(() => {
		if (items.length === 0 || !isTauriRuntime()) {
			setParsedByKey(demoParseHits(items, mode));
			return;
		}
		let cancelled = false;
		void parseHits(items, mode).then((next) => {
			if (!cancelled) setParsedByKey(next);
		});
		return (): void => {
			cancelled = true;
		};
	}, [items, mode]);

	return parsedByKey;
}
