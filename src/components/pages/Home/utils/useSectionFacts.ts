import { exampleItems, examplePool, libraryEmpty, nothingYet } from "./examples.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQueries, useQuery } from "@tanstack/react-query";
import { seriesByGenreOptions } from "@/api/Search/index.ts";
import { homeBlockDataOptions, type HomeBlock, type HomeBlockItem, type HomeBuilder } from "@/api/Home/index.ts";
import { sectionKind } from "./catalog.ts";
import { useMemo } from "react";

import type { Mode } from "@/types/common.ts";

type SectionFacts = {
	/** What each section turned out to show (a source, a genre), by id. */
	abouts: Record<string, string | undefined>;
	/** How many the selected one has. */
	total: number | undefined;
	/** Popular series, to show what a section would look like. */
	pool: ReturnType<typeof examplePool>;
	/** Example items, by section, for the ones that have nothing of their own. */
	examples: Record<string, ReadonlyArray<HomeBlockItem>>;
	/** The ready-made cards do not know yet what they will show. */
	isLoading: boolean;
};

/**
 * What the sections of the builder hold, and examples for those that hold nothing while the library is empty.
 *
 * @example
 * ```ts
 * const { abouts, examples } = useSectionFacts({ mode, blocks, builder, selected });
 * ```
 */
export default function useSectionFacts({
	mode,
	blocks,
	builder,
	selected,
}: {
	mode: Mode;
	blocks: ReadonlyArray<HomeBlock>;
	builder: HomeBuilder | undefined;
	selected: HomeBlock | null;
}): SectionFacts {
	// Hooks
	/** What the preview's sections asked for: names for the list, and which ones need examples. It asks for the selected one itself. */
	const known = useQueries({
		queries: blocks.map((block) => ({ ...homeBlockDataOptions(mode, block.id), enabled: isTauriRuntime() && block.id === selected?.id })),
	});
	const abouts = Object.fromEntries(blocks.map((block, index) => [block.id, known[index]?.data?.about]));
	const total = selected ? known[blocks.indexOf(selected)]?.data?.total : undefined;

	const lacking = builder?.previews.some((preview) => preview.items.length === 0) ?? false;
	const shelves = useQuery({ ...seriesByGenreOptions(mode), enabled: isTauriRuntime() && lacking });
	const pool = useMemo(() => examplePool(shelves.data ?? []), [shelves.data]);

	/** A rule of your own that finds nothing in a library with series says so: that is its answer. */
	const bare = builder !== undefined && libraryEmpty(builder);
	const examples = Object.fromEntries(
		blocks.flatMap((block, index) => {
			if (!builder || !nothingYet(known[index]?.data) || (sectionKind(block.type).many && !bare)) return [];
			const items = exampleItems(block.type, pool, mode, block.config.limit);
			return items.length > 0 ? [[block.id, items]] : [];
		}),
	);

	return { abouts, total, pool, examples, isLoading: builder === undefined || (lacking && shelves.isPending) };
}
