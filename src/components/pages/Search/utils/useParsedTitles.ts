import { parseTitle, type ParsedRelease } from "@/api/Parse/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useState } from "react";
import { demoParse, hitKey } from "./index.ts";

import type { SearchHit } from "@/api/Search/index.ts";
import type { Mode } from "@/types/common.ts";

type Keyed = { hit: SearchHit; key: string };

/** Parses outlive the page, so a search kept for the session shows its rows on the first paint when Search opens again. */
const CACHES = new Map<Mode, Map<string, ParsedRelease>>();

/** Past this many names a cache starts over; a session rarely gets near it. */
const CACHE_LIMIT = 5000;

function cacheFor(mode: Mode): Map<string, ParsedRelease> {
	let cache = CACHES.get(mode);
	if (!cache || cache.size > CACHE_LIMIT) {
		cache = new Map();
		CACHES.set(mode, cache);
	}
	return cache;
}

function keyedHits(items: ReadonlyArray<SearchHit>): Array<Keyed> {
	return items.map((hit, index) => ({ hit, key: hitKey(hit, index) }));
}

function pick(keyed: ReadonlyArray<Keyed>, cache: ReadonlyMap<string, ParsedRelease>): Record<string, ParsedRelease> {
	const out: Record<string, ParsedRelease> = {};
	for (const { key } of keyed) {
		const parsed = cache.get(key);
		if (parsed) out[key] = parsed;
	}
	return out;
}

/**
 * What each hit's name says, in the order of `items`, from the same cache as the rows. For a list that is put together before it shows.
 *
 * @example
 * ```ts
 * const parsed = await parseHits(hits, "anime");
 * ```
 */
export async function parseHits(items: ReadonlyArray<SearchHit>, mode: Mode): Promise<Array<ParsedRelease>> {
	const cache = cacheFor(mode);
	return Promise.all(
		keyedHits(items).map(async ({ hit, key }) => {
			const known = cache.get(key);
			if (known) return known;
			const parsed = isTauriRuntime() ? await parseTitle(hit.title, mode).catch(() => demoParse(hit.title, mode)) : demoParse(hit.title, mode);
			cache.set(key, parsed);
			return parsed;
		}),
	);
}

/**
 * Parsed release info for each search hit, by `hitKey`. A row is parsed once: later updates of the same search only parse the new rows.
 *
 * Why the cache: results stream in, and every update used to parse every row again. Until the new set came back, rows had no `isBatch` and sat
 * in the wrong group, then jumped when it arrived. With the cache a known row never loses its parse, so it never changes group. The cache is
 * per mode and lasts the session, so known rows are there on the first render.
 *
 * @example
 * ```ts
 * const parsedByKey = useParsedTitles(items, mode);
 * ```
 */
export default function useParsedTitles(items: ReadonlyArray<SearchHit>, mode: Mode): Record<string, ParsedRelease> {
	// State
	const [parsedByKey, setParsedByKey] = useState<Record<string, ParsedRelease>>(() => pick(keyedHits(items), cacheFor(mode)));

	// Effects
	useEffect(() => {
		const cache = cacheFor(mode);
		const keyed = keyedHits(items);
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
