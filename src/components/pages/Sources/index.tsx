import { PAGE_HOST, PAGE_ITEM, summarize, type SearchAsks, type SourceEntry, type SourcesTab } from "./utils/index.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { sourcesListOptions } from "@/api/Sources/index.ts";
import { useMemo, useState, type ReactNode } from "react";
import SourcesHeader from "./parts/SourcesHeader.tsx";
import SourcesTabs from "./parts/SourcesTabs.tsx";
import SourcesHero from "./parts/SourcesHero.tsx";
import { AnimatePresence, m } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import StartGuide from "./parts/StartGuide.tsx";

/**
 * Sources page: where releases come from. Installed, available and repository sources, plus how Search asks them.
 *
 * Trap: block 1 of RC-13 is the shell only. Every count and name comes from `utils/sourcesPlaceholders.ts`, and nothing calls the Rust side yet.
 *
 * @example
 * ```tsx
 * <Route path="/Sources" element={<SourcesPage />} />
 * ```
 */
export default function SourcesPage(): ReactNode {
	// State
	const [tab, setTab] = useState<SourcesTab>("installed");
	const [hintsHidden, setHintsHidden] = useState<boolean>(false);
	const [searchAsks, setSearchAsks] = useState<SearchAsks>("all");

	// Hooks
	const { mode } = useLayout();
	const { data = [] } = useQuery(sourcesListOptions(mode));
	useAmbientFocus(null, "calm");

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
