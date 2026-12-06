import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import TabPlaceholder from "./TabPlaceholder.tsx";
import EmptyState from "./EmptyState.tsx";
import LegalNote from "./LegalNote.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/types.ts";
import type { SourcesTab } from "../utils/types.ts";
import type { ReactNode } from "react";

type SourcesTabsProps = {
	onTabChange: (next: SourcesTab) => void;
	onAddRepository: () => void;
	installedCount: number;
	repoCount: number;
	tab: SourcesTab;
	mode: Mode;
};

const TRIGGER_CLASS = "rounded-full px-3 py-1.5 text-[13.5px] font-medium aria-selected:font-semibold";

function toSourcesTab(value: string): SourcesTab {
	return value === "available" || value === "repos" ? value : "installed";
}

function Count({ value }: { value: number }): ReactNode {
	return <span className="ms-0.5 text-[11.5px] tabular-nums opacity-70">{value}</span>;
}

/**
 * Quiet tabs: Installed, Available, Repositories. A thin primary bar glides under the chosen one.
 *
 * Trap: the bodies are placeholders. Installed shows the empty state when nothing is installed; otherwise it waits for the source list (block 2).
 * Tabs mounts only the chosen panel (`lazy`), and each panel slides in on its own.
 *
 * @example
 * ```tsx
 * <SourcesTabs mode="anime" tab={tab} onTabChange={setTab} installedCount={4} repoCount={1} onAddRepository={openRepos} />
 * ```
 */
export default function SourcesTabs({ mode, tab, onTabChange, installedCount, repoCount, onAddRepository }: SourcesTabsProps): ReactNode {
	return (
		<Tabs lazy variant="underline" size="sm" value={tab} onValueChange={(next) => onTabChange(toSourcesTab(next))}>
			<Tabs.List aria-label="Sources view" className="gap-1 border-b-0">
				<Tabs.Trigger value="installed" indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
					Installed
					<Count value={installedCount} />
				</Tabs.Trigger>
				<Tabs.Trigger value="available" indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
					Available
				</Tabs.Trigger>
				<Tabs.Trigger value="repos" indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
					Repositories
					<Count value={repoCount} />
				</Tabs.Trigger>
			</Tabs.List>
			<Tabs.Content value="installed">
				{installedCount === 0 ? (
					<EmptyState mode={mode} onAddRepository={onAddRepository} />
				) : (
					<>
						{/* ponytail: placeholder. The installed list lands in block 2. */}
						<TabPlaceholder>Your {installedCount === 1 ? "source" : "sources"} will be listed here.</TabPlaceholder>
						<LegalNote className="mt-6" />
					</>
				)}
			</Tabs.Content>
			<Tabs.Content value="available">
				{/* ponytail: placeholder. Browsing repositories lands in block 7. */}
				<TabPlaceholder>Nothing to browse yet. Sources from the repositories you add will appear here.</TabPlaceholder>
			</Tabs.Content>
			<Tabs.Content value="repos">
				{/* ponytail: placeholder. The repository list lands in block 6. */}
				<TabPlaceholder>No repositories yet. Paste an address above to begin.</TabPlaceholder>
			</Tabs.Content>
		</Tabs>
	);
}
