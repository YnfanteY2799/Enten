import { useSettingsSlice } from "@/stores/settingsStore.ts";
import type useSearchForm from "../utils/useSearchForm.ts";
import SourceRulesNote from "./SourceRulesNote.tsx";
import { libraryMatches } from "../utils/index.ts";
import { useMemo, type ReactNode } from "react";
import GlideHeight from "./GlideHeight.tsx";
import InYourLibrary from "./InYourLibrary.tsx";
import SearchResults from "./SearchResults.tsx";
import NothingFound from "./NothingFound.tsx";
import SearchFailed from "./SearchFailed.tsx";
import AlsoAsked from "./AlsoAsked.tsx";

import type { Mode } from "@/types/common.ts";
import type { Source } from "@/api/Sources/index.ts";
import type { LibraryItem } from "@/api/Library/index.ts";
import type { ParsedRelease } from "@/api/Parse/index.ts";

type SearchFoundProps = {
	mode: Mode;
	form: ReturnType<typeof useSearchForm>;
	sources: ReadonlyArray<Source>;
	sourceNames: Readonly<Record<string, string>>;
	library: ReadonlyArray<LibraryItem>;
	libraryKeys: ReadonlyArray<string>;
	parsedByKey: Readonly<Record<string, ParsedRelease>>;
	activeFilters: number;
};

/**
 * The page while there is a search: what the library has of it, then the releases, or why there are none.
 *
 * @example
 * ```tsx
 * <SearchFound mode="anime" form={form} sources={sources} sourceNames={names} library={library} libraryKeys={keys} parsedByKey={parsed} activeFilters={0} />
 * ```
 */
export default function SearchFound({ mode, form, sources, sourceNames, library, libraryKeys, parsedByKey, activeFilters }: SearchFoundProps): ReactNode {
	// Hooks
	const { value: prefs } = useSettingsSlice("search");

	// Constants
	const { sort, filters, shownSources, searchedQuery, search, get, kept } = form;
	const { phase } = search;
	const runId = search.startedAt ?? 0;
	const picked = shownSources.length > 0;
	const askedIds = new Set(shownSources);

	// Memoized Constants
	const mine = useMemo(() => libraryMatches(library, searchedQuery), [library, searchedQuery]);

	return (
		<>
			<GlideHeight>{prefs.libraryFirst && <InYourLibrary items={mine} />}</GlideHeight>
			<SearchResults
				key={runId}
				runId={runId}
				resumed={kept !== null && search.startedAt === kept.startedAt}
				query={searchedQuery}
				mode={mode}
				phase={phase}
				items={search.items}
				sort={sort}
				sourceFilter={shownSources}
				sourceNames={sourceNames}
				libraryKeys={libraryKeys}
				parsedByKey={parsedByKey}
				libraryFirst={prefs.libraryFirst}
				error={search.error}
				getPhases={get.phases}
				getErrors={get.errors}
				getNotes={get.notes}
				onGet={(hit, key): void => void get.start(hit, key)}
				also={search.also}
				note={
					<>
						<AlsoAsked
							also={search.also}
							exact={filters.exact === true}
							onExactChange={(exact): void => form.changeFilters({ ...filters, exact: exact ? true : null })}
						/>
						<SourceRulesNote sources={picked ? sources.filter((source) => askedIds.has(source.id)) : sources} />
					</>
				}
				failed={<SearchFailed onRetry={form.retry} />}
				empty={
					<NothingFound
						mode={mode}
						query={searchedQuery}
						filtered={activeFilters > 0}
						onLookInOther={form.lookInOtherMode}
						onResetFilters={form.resetFilters}
						onAskAll={picked ? (): void => form.changeSources([]) : undefined}
						onClear={form.clear}
					/>
				}
			/>
		</>
	);
}
