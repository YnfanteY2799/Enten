import { parseTitle, type ParsedRelease } from "@/api/Parse/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useRef, useState } from "react";
import { demoParse, hitKey } from "./index.ts";

import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type Keyed = { hit: SearchHit; key: string };

function pick(keyed: ReadonlyArray<Keyed>, cache: ReadonlyMap<string, ParsedRelease>): Record<string, ParsedRelease> {
	const out: Record<string, ParsedRelease> = {};
	for (const { key } of keyed) {
		const parsed = cache.get(key);
		if (parsed) out[key] = parsed;
	}
	return out;
}

/**
 * Parsed release info for each search hit, by `hitKey`. A row is parsed once: later updates of the same search only parse the new rows.
 *
 * Why the cache: results stream in, and every update used to parse every row again. Until the new set came back, rows had no `isBatch` and sat
 * in the wrong group, then jumped when it arrived. With the cache a known row never loses its parse, so it never changes group.
 *
 * @example
 * ```ts
 * const parsedByKey = useParsedTitles(items, mode);
 * ```
 */
export default function useParsedTitles(items: ReadonlyArray<SearchHit>, mode: Mode): Record<string, ParsedRelease> {
	// Refs
	const cacheRef = useRef<Map<string, ParsedRelease>>(new Map());

	// State
	const [parsedByKey, setParsedByKey] = useState<Record<string, ParsedRelease>>({});

	// Effects
	useEffect(() => {
		const cache = cacheRef.current;
		const keyed = items.map((hit, index) => ({ hit, key: hitKey(hit, index) }));
		const missing = keyed.filter(({ key }) => !cache.has(key));
		if (!isTauriRuntime()) {
			for (const { hit, key } of missing) cache.set(key, demoParse(hit.title, mode));
			setParsedByKey(pick(keyed, cache));
			return;
		}
		// What is known shows now; the new rows join as soon as they are parsed.
		setParsedByKey(pick(keyed, cache));
		if (missing.length === 0) return;
		let cancelled = false;
		void Promise.all(
			missing.map(async ({ hit, key }) => {
				try {
					cache.set(key, await parseTitle(hit.title, mode));
				} catch {
					// The rough local parse still places the row in a group, so it is never held back.
					cache.set(key, demoParse(hit.title, mode));
				}
			}),
		).then(() => {
			if (!cancelled) setParsedByKey(pick(keyed, cache));
		});
		return (): void => {
			cancelled = true;
		};
	}, [items, mode]);

	return parsedByKey;
}
