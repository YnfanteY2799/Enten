import { freshReleasesOptions, type SearchHit } from "@/api/Search/index.ts";
import { hitInLibrary, hitKey, type GetPhase } from "../utils/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useQuery } from "@tanstack/react-query";
import useParsedTitles from "../utils/useParsedTitles.ts";
import SearchResultRow from "./SearchResultRow.tsx";

import { useMemo, useState, type ReactNode } from "react";
import type { Mode } from "@/types/common.ts";

type FreshReleasesProps = {
	mode: Mode;
	sourceNames: Readonly<Record<string, string>>;
	libraryKeys: ReadonlyArray<string>;
	getPhases: Record<string, GetPhase>;
	getErrors: Record<string, string>;
	getNotes: Record<string, string>;
	/** Get for one row. `key` is the row's own (`fresh:` and its `hitKey`), so it never shares a state with a result row. */
	onGet: (hit: SearchHit, key: string) => void;
};

/** Rows shown: the newest few, not a feed. */
const SHOWN = 5;

/** Keys of these rows, apart from the results' keys. */
export function freshKey(hit: SearchHit, index: number): string {
	return `fresh:${hitKey(hit, index)}`;
}

/**
 * *Fresh from your sources* on the open Search page (RC-11): the newest releases your sources list right now, as quiet result rows with
 * Get. It is a search with no words, so each source answers with its own newest page, already merged across sources.
 *
 * Why collected and not live: a finished list of five does not need to stream, and it stays cached for five minutes, so coming back to
 * Search does not ask every source again. Hidden when nothing came, and outside the desktop app.
 *
 * @example
 * ```tsx
 * <FreshReleases mode="anime" sourceNames={names} libraryKeys={keys} getPhases={get.phases} getErrors={get.errors} getNotes={get.notes} onGet={get.start} />
 * ```
 */
export default function FreshReleases({ mode, sourceNames, libraryKeys, getPhases, getErrors, getNotes, onGet }: FreshReleasesProps): ReactNode {
	// State
	const [expandedKey, setExpandedKey] = useState<string | null>(null);

	// Hooks
	const t = useT();
	const { data, isPending } = useQuery({ ...freshReleasesOptions(mode), enabled: isTauriRuntime() });

	// Constants
	const shown = useMemo(() => [...(data ?? [])].sort((a, b) => (b.publishedUnix ?? 0) - (a.publishedUnix ?? 0)).slice(0, SHOWN), [data]);
	const parsedByKey = useParsedTitles(shown, mode);

	if (!isTauriRuntime() || (!isPending && shown.length === 0)) return null;

	return (
		<section aria-labelledby="fresh-releases" className="flex flex-col gap-2.5">
			<div className="flex items-baseline justify-between gap-4">
				<h2 id="fresh-releases" className="flex items-baseline gap-2 font-heading text-[24px] font-semibold text-foreground">
					{t("search.fresh.title")}
					<span aria-hidden className="font-heading text-[12px] font-normal tracking-[0.2em] text-primary">
						新着
					</span>
				</h2>
				<p className="text-[12.5px] text-muted-foreground">{t("search.fresh.caption")}</p>
			</div>
			{isPending ? (
				<p role="status" className="text-[13.5px] text-muted-foreground">
					{t("search.fresh.asking")}
				</p>
			) : (
				<ul className="m-0 flex list-none flex-col rounded-[24px] border border-border/60 bg-card/70 px-4 py-1 shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:bg-card/55">
					{shown.map((hit, index) => {
						const parsed = parsedByKey[hitKey(hit, index)] ?? null;
						const key = freshKey(hit, index);
						return (
							<SearchResultRow
								key={key}
								hit={hit}
								mode={mode}
								terms={[]}
								sourceNames={sourceNames}
								expanded={expandedKey === key}
								parsed={parsed}
								getPhase={getPhases[key] ?? "idle"}
								getError={getErrors[key] ?? null}
								getNote={getNotes[key] ?? null}
								inLibrary={hitInLibrary(hit, parsed, libraryKeys)}
								onToggle={(): void => setExpandedKey((prev) => (prev === key ? null : key))}
								onGet={(): void => onGet(hit, key)}
							/>
						);
					})}
				</ul>
			)}
		</section>
	);
}
