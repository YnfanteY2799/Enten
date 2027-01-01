import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useSaveSearch from "../utils/useSaveSearch.ts";
import type useSearchForm from "../utils/useSearchForm.ts";
import SearchHero from "./SearchHero.tsx";

import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";
import type { Source } from "@/api/Sources/index.ts";

const NO_RECENT: ReadonlyArray<string> = [];

type SearchTopProps = {
	mode: Mode;
	form: ReturnType<typeof useSearchForm>;
	sources: ReadonlyArray<Source>;
	/** The sources are not known yet. */
	loading: boolean;
	activeFilters: number;
};

/**
 * The hero of the page, with what is in the form, the last searches, and *Save search*.
 *
 * @example
 * ```tsx
 * <SearchTop mode="anime" form={form} sources={sources} loading={false} activeFilters={0} />
 * ```
 */
export default function SearchTop({ mode, form, sources, loading, activeFilters }: SearchTopProps): ReactNode {
	// Hooks
	const { value: prefs } = useSettingsSlice("search");

	// Constants
	const { query, sort, filters, shownSources, searching, searchedQuery, search, paste, pickRecent } = form;
	const { phase } = search;

	// Dependant Hooks
	// *Save search* keeps the words in the box with the filters on screen (D-76 b), searched or not yet.
	const save = useSaveSearch(mode, paste.pasted === null ? query.trim() || searchedQuery : searchedQuery, {
		...filters,
		sort,
		sources: shownSources.length > 0 ? shownSources : undefined,
	});

	return (
		<SearchHero
			mode={mode}
			query={query}
			busy={phase === "searching" || phase === "partial"}
			isNew={query.trim() !== "" && query.trim() !== search.words}
			disabled={sources.length === 0 && !loading}
			compact={searching}
			sources={sources}
			filters={filters}
			sort={sort}
			sourceFilter={shownSources}
			recent={prefs.recent ? search.recent : NO_RECENT}
			answers={search.answers}
			items={search.items}
			activeFilters={activeFilters}
			save={save}
			onQueryChange={form.setQuery}
			onSubmit={form.submit}
			paste={paste}
			onSearchPasted={form.searchPasted}
			onClear={form.clear}
			onFiltersChange={form.changeFilters}
			onResetFilters={form.resetFilters}
			onSortChange={form.changeSort}
			onSourcesChange={form.changeSources}
			onRecentPick={pickRecent}
			onRecentForget={search.forgetRecent}
			onRecentClear={search.clearRecent}
		/>
	);
}
