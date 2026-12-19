import { compareHits, demoParse, hitInLibrary, hitKey, hitMatchesSources, type GetPhase, type SearchPhase, type SearchSort } from "../utils/index.ts";
import { parseTitle, type ParsedRelease } from "@/api/Parse/index.ts";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SearchResultRow from "./SearchResultRow.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { SearchHit } from "@/api/Search/index.ts";

type SearchResultsProps = {
	mode: Mode;
	sort: SearchSort;
	phase: SearchPhase;
	error: string | null;
	libraryFirst: boolean;
	items: ReadonlyArray<SearchHit>;
	libraryKeys: ReadonlyArray<string>;
	getPhases: Record<string, GetPhase>;
	sourceFilter: ReadonlyArray<string>;
	onGet: (hit: SearchHit, key: string) => void;
	sourceNames: Readonly<Record<string, string>>;
};

type KeyedHit = { hit: SearchHit; key: string };

type SearchResultsListProps = {
	mode: Mode;
	sorted: ReadonlyArray<KeyedHit>;
	parsedByKey: Record<string, ParsedRelease>;
	libraryKeys: ReadonlyArray<string>;
	getPhases: Record<string, GetPhase>;
	sourceNames: Readonly<Record<string, string>>;
	onGet: (hit: SearchHit, key: string) => void;
};

function SearchResultsList(props: SearchResultsListProps): ReactNode {
	// Props
	const { mode, sorted, parsedByKey, libraryKeys, getPhases, sourceNames, onGet } = props;

	// State
	const [expandedKey, setExpandedKey] = useState<string | null>(null);

	return (
		<ul className="flex flex-col">
			{sorted.map(({ hit, key }) => (
				<SearchResultRow
					key={key}
					hit={hit}
					mode={mode}
					sourceNames={sourceNames}
					expanded={expandedKey === key}
					parsed={parsedByKey[key] ?? null}
					getPhase={getPhases[key] ?? "idle"}
					inLibrary={hitInLibrary(hit, parsedByKey[key], libraryKeys)}
					onToggle={(): void => {
						setExpandedKey((prev) => (prev === key ? null : key));
					}}
					onGet={(): void => onGet(hit, key)}
				/>
			))}
		</ul>
	);
}

/**
 * Status line + sorted / filtered result list with parse tags and source chips.
 *
 * @example
 * ```tsx
 * <SearchResults mode="anime" phase={phase} items={items} sort="seeders" … />
 * ```
 */
export default function SearchResults(props: SearchResultsProps): ReactNode {
	// Props
	const { mode, phase, items, sort, sourceFilter, sourceNames, libraryKeys, libraryFirst, error, getPhases, onGet } = props;

	// State
	const [parsedByKey, setParsedByKey] = useState<Record<string, ParsedRelease>>({});

	// Hooks
	const t = useT();

	// Memoized Constants
	const keyed = useMemo<Array<KeyedHit>>(
		(): Array<KeyedHit> => items.map((hit, index) => ({ hit, key: hitKey(hit, index) })).filter(({ hit }) => hitMatchesSources(hit, sourceFilter)),
		[items, sourceFilter],
	);
	const sorted = useMemo<Array<KeyedHit>>(
		(): Array<KeyedHit> =>
			[...keyed].sort((a, b) =>
				compareHits(
					a.hit,
					b.hit,
					sort,
					libraryFirst,
					hitInLibrary(a.hit, parsedByKey[a.key], libraryKeys),
					hitInLibrary(b.hit, parsedByKey[b.key], libraryKeys),
				),
			),
		[keyed, sort, libraryFirst, libraryKeys, parsedByKey],
	);
	const resultsIdentity = useMemo((): string => keyed.map((row) => row.key).join("\n"), [keyed]);

	// Constants
	const status =
		phase === "searching"
			? t("search.status.searching")
			: phase === "partial"
				? t("search.status.partial")
				: phase === "done"
					? t("search.status.done", { count: keyed.length })
					: phase === "error"
						? (error ?? t("search.status.error"))
						: null;

	// Effects
	useEffect(() => {
		if (items.length === 0) {
			setParsedByKey({});
			return;
		}

		const allKeyed = items.map((hit, index) => ({ hit, key: hitKey(hit, index) }));

		if (!isTauriRuntime()) {
			const next: Record<string, ParsedRelease> = {};
			for (const { hit, key } of allKeyed) next[key] = demoParse(hit.title, mode);
			setParsedByKey(next);
			return;
		}

		let cancelled = false;
		void (async (): Promise<void> => {
			const entries = await Promise.all(
				allKeyed.map(async ({ hit, key }) => {
					try {
						const parsed = await parseTitle(hit.title, mode);
						return [key, parsed] as const;
					} catch {
						return null;
					}
				}),
			);
			if (cancelled) return;
			const next: Record<string, ParsedRelease> = {};
			for (const entry of entries) {
				if (!entry) continue;
				next[entry[0]] = entry[1];
			}
			setParsedByKey(next);
		})();

		return (): void => {
			cancelled = true;
		};
	}, [items, mode]);

	if (phase === "idle") {
		return <p className="py-10 text-center text-[14px] text-muted-foreground">{t("search.empty.query")}</p>;
	}

	return (
		<div className="flex flex-col gap-3">
			{status && (
				<p role="status" className={phase === "error" ? "text-[13px] text-destructive" : "text-[13px] text-muted-foreground"}>
					{status}
				</p>
			)}
			{phase === "done" && keyed.length === 0 ? (
				<p className="py-8 text-center text-[14px] text-muted-foreground">{t("search.empty.results")}</p>
			) : (
				<SearchResultsList
					key={resultsIdentity}
					mode={mode}
					sorted={sorted}
					parsedByKey={parsedByKey}
					libraryKeys={libraryKeys}
					getPhases={getPhases}
					sourceNames={sourceNames}
					onGet={onGet}
				/>
			)}
		</div>
	);
}
