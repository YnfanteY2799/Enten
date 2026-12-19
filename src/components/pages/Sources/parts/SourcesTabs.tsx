import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import InstalledList from "./InstalledList.tsx";
import EmptyState from "./EmptyState.tsx";
import TabPlaceholder from "./TabPlaceholder.tsx";
import ReposTab from "./ReposTab.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { Source, Repo } from "@/api/Sources/index.ts";
import type { SourcesTab } from "../utils/index.ts";
import type { ReactNode } from "react";

type SourcesTabsProps = {
	mode: Mode;
	tab: SourcesTab;
	repoCount: number;
	busyId: string | null;
	installedCount: number;
	onPasteFeed: () => void;
	onReposChanged: () => void;
	repos: ReadonlyArray<Repo>;
	onAddRepository: () => void;
	sources: ReadonlyArray<Source>;
	onOpenSource: (id: string) => void;
	onTestSource: (id: string) => void;
	checkingIds: ReadonlyArray<string>;
	onTabChange: (next: SourcesTab) => void;
	testNotes: Readonly<Record<string, string>>;
	onMoveSource: (id: string, direction: -1 | 1) => void;
	onReorderSources: (ids: ReadonlyArray<string>) => void;
	onEnabledChange: (id: string, enabled: boolean) => void;
	onBulkEnable: (ids: ReadonlyArray<string>, enabled: boolean) => void;
	onBulkCheck: (ids: ReadonlyArray<string>) => void;
	onBulkRemove: (ids: ReadonlyArray<string>) => void;
	onSourcesChanged: () => void;
	healthById: Readonly<Record<string, ReadonlyArray<number>>>;
};

const TRIGGER_CLASS = "rounded-full px-3 py-1.5 text-[13.5px] font-medium aria-selected:font-semibold";

function toSourcesTab(value: string): SourcesTab {
	return value === "available" || value === "repos" ? value : "installed";
}

function Count({ value }: { value: number }): ReactNode {
	return <span className="ms-0.5 text-[11.5px] tabular-nums opacity-70">{value}</span>;
}

/**
 * Quiet tabs: Installed, Available, Repositories.
 *
 * Trap: Available stays a placeholder until repo plugin listing IPC is exposed; Install still works from Setup/local for now.
 *
 * @example
 * ```tsx
 * <SourcesTabs mode="anime" tab={tab} sources={sources} repos={repos} … />
 * ```
 */
export default function SourcesTabs(props: SourcesTabsProps): ReactNode {
	// Props
	const {
		tab,
		mode,
		repos,
		busyId,
		sources,
		repoCount,
		testNotes,
		healthById,
		onTabChange,
		checkingIds,
		onPasteFeed,
		onOpenSource,
		onTestSource,
		onMoveSource,
		onReorderSources,
		installedCount,
		onReposChanged,
		onEnabledChange,
		onBulkEnable,
		onBulkCheck,
		onBulkRemove,
		onAddRepository,
		onSourcesChanged,
	} = props;

	// Hooks
	const t = useT();

	return (
		<Tabs lazy variant="underline" size="sm" value={tab} onValueChange={(next) => onTabChange(toSourcesTab(next))}>
			<Tabs.List aria-label={t("sources.title")} className="gap-1 border-b-0">
				<Tabs.Trigger value="installed" indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
					{t("sources.tabs.installed")}
					<Count value={installedCount} />
				</Tabs.Trigger>
				<Tabs.Trigger value="available" indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
					{t("sources.tabs.available")}
				</Tabs.Trigger>
				<Tabs.Trigger value="repos" indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
					{t("sources.tabs.repos")}
					<Count value={repoCount} />
				</Tabs.Trigger>
			</Tabs.List>
			<Tabs.Content value="installed">
				{installedCount === 0 ? (
					<EmptyState mode={mode} onAddRepository={onAddRepository} onPasteFeed={onPasteFeed} />
				) : (
					<InstalledList
						busyId={busyId}
						sources={sources}
						testNotes={testNotes}
						onOpen={onOpenSource}
						onTest={onTestSource}
						onMove={onMoveSource}
						onReorder={onReorderSources}
						healthById={healthById}
						checkingIds={checkingIds}
						onEnabledChange={onEnabledChange}
						onBulkEnable={onBulkEnable}
						onBulkCheck={onBulkCheck}
						onBulkRemove={onBulkRemove}
						onSourcesChanged={onSourcesChanged}
					/>
				)}
			</Tabs.Content>
			<Tabs.Content value="available">
				{/* ponytail: Available needs a plugins-from-repo list command; install IPC exists but nothing to browse yet. */}
				<TabPlaceholder>
					{repoCount === 0
						? "Nothing to browse yet. Add a repository first, then sources from it will show here."
						: `${repoCount === 1 ? "One repository is" : `${repoCount} repositories are`} added. Browsing Available lands when the repo catalogue IPC is wired.`}
				</TabPlaceholder>
			</Tabs.Content>
			<Tabs.Content value="repos">
				<ReposTab repos={repos} onChanged={onReposChanged} />
			</Tabs.Content>
		</Tabs>
	);
}
