import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import { PAGE_HOST, PAGE_ITEM } from "../utils/sourcesMotion.ts";
import { useMemo, useState, type ReactNode } from "react";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { summarize } from "../utils/sourcesSummary.ts";
import { AnimatePresence, m } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import SourcesHeader from "./SourcesHeader.tsx";
import SourcesHero from "./SourcesHero.tsx";
import SourcesTabs from "./SourcesTabs.tsx";
import StartGuide from "./StartGuide.tsx";

import type { SearchAsks, SourceEntry, SourcesTab } from "../utils/types.ts";

/**
 * The Sources page body: header, hero, Start here, tabs.
 *
 * Trap: must render inside `MainAppProvider`, because it reads the mode from `useLayout`.
 * Start here shows when there is nothing yet (no repository or no source) or when `?start=1` forces it. Hiding it is remembered only until the page unmounts.
 *
 * @example
 * ```tsx
 * <MainAppProvider>
 *   <SourcesScreen />
 * </MainAppProvider>
 * ```
 */
export default function SourcesScreen(): ReactNode {
	// State
	const [tab, setTab] = useState<SourcesTab>("installed");
	const [hintsHidden, setHintsHidden] = useState<boolean>(false);
	const [searchAsks, setSearchAsks] = useState<SearchAsks>("all");

	// Hooks
	const { mode } = useLayout();
	const { data = [] } = useQuery(sourcesListOptions(mode));

	// Memoized Constants
	const summary = useMemo(() => summarize(data as Array<SourceEntry>), [data]);

	// Constants
	const showStart = !hintsHidden && data.length === 0;

	return (
		<m.div
			initial="hidden"
			animate="visible"
			variants={PAGE_HOST}
			className="mx-auto w-full max-w-380 px-10 pt-9 pb-16 max-md:px-4 max-md:pt-3 max-md:pb-8 2xl:px-14"
		>
			<m.div variants={PAGE_ITEM}>
				<SourcesHeader mode={mode} />
			</m.div>
			<m.div variants={PAGE_ITEM}>
				<SourcesHero sources={data} summary={summary} lastCheck={"data.lastCheck"} searchAsks={searchAsks} onSearchAsksChange={setSearchAsks} />
			</m.div>
			<AnimatePresence initial={false}>
				{showStart && (
					<StartGuide
						key="start"
						repoCount={0}
						checked={false}
						sourceCount={data.length}
						onHide={() => setHintsHidden(true)}
						onAddRepository={() => setTab("repos")}
					/>
				)}
			</AnimatePresence>
			<m.div variants={PAGE_ITEM}>
				<SourcesTabs tab={tab} mode={mode} onTabChange={setTab} repoCount={9} installedCount={data.length} onAddRepository={() => setTab("repos")} />
			</m.div>
		</m.div>
	);
}
