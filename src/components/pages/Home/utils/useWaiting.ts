import { homeBlockDataOptions, homeBuilderOptions, type HomeBlock } from "@/api/Home/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQueries, useQuery } from "@tanstack/react-query";
import { libraryEmpty, nothingYet } from "./examples.ts";
import { needsLibrary } from "./catalog.ts";

import type { Mode } from "@/types/common.ts";

type Waiting = {
	/** The sections that are gathered at the bottom, and the ones that keep their place. */
	waiting: Array<HomeBlock>;
	placed: Array<HomeBlock>;
	/** Whether this one is gathered is not known yet. */
	isOpen: (block: HomeBlock) => boolean;
};

/**
 * While the library is empty, the sections only it can fill wait together at the bottom.
 *
 * @example
 * ```ts
 * const { placed, waiting } = useWaiting(mode, shown);
 * ```
 */
export default function useWaiting(mode: Mode, shown: Array<HomeBlock>): Waiting {
	// Constants
	const local = shown.filter((block) => needsLibrary(block.type));
	/** The same answers the sections themselves ask for. */
	const answers = useQueries({ queries: local.map((block) => ({ ...homeBlockDataOptions(mode, block.id), enabled: isTauriRuntime() })) });
	const lacking = new Set(local.filter((_, index) => nothingYet(answers[index]?.data)).map((block) => block.id));
	const library = useQuery({ ...homeBuilderOptions(mode), enabled: isTauriRuntime() && lacking.size > 1 });
	const bare = library.data !== undefined && libraryEmpty(library.data);
	/** One alone keeps its place: there is nothing to gather. */
	const gathers = bare && lacking.size > 1;
	const waiting = gathers ? shown.filter((block) => lacking.has(block.id)) : [];
	const placed = gathers ? shown.filter((block) => !lacking.has(block.id)) : shown;
	const settling = lacking.size > 1 && library.isPending;

	return { waiting, placed, isOpen: (block) => settling && lacking.has(block.id) };
}
