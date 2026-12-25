import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import InstalledList from "./InstalledList.tsx";
import EmptyState from "./EmptyState.tsx";
import AvailableTab from "./AvailableTab.tsx";
import ReposTab from "./ReposTab.tsx";
import UpdatesStrip from "./UpdatesStrip.tsx";

import type { Mode } from "@/types/common.ts";
import type { Source, Repo, SourceHealthSnapshot } from "@/api/Sources/index.ts";
import type { SourcesTab } from "../utils/index.ts";
import type { ReactNode } from "react";

type SourcesTabsProps = {
	mode: Mode;
	tab: SourcesTab;
	repoCount: number;
	busyId: string | null;
	installedCount: number;
	/** `&empty=1`: Installed shows its empty state whatever is installed. */
	showEmpty?: boolean;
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
	onMoveTitles: (id: string) => void;
	onSourcesChanged: () => void;
	healthById: Readonly<Record<string, SourceHealthSnapshot>>;
};

const TRIGGER_CLASS = "rounded-full px-3 py-2 text-[15px] font-medium aria-selected:font-semibold";

function toSourcesTab(value: string): SourcesTab {
	return value === "available" || value === "repos" ? value : "installed";
}

function Count({ value }: { value: number }): ReactNode {
	return <span className="ms-1 text-[13px] tabular-nums opacity-70">{value}</span>;
}

/**
 * Quiet tabs: Installed, Available, Repositories.
 *
 * Trap: Available lists cached repo indexes (refresh repos to update). Move titles stays on the sheet for F87.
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
		showEmpty = false,
		onReposChanged,
		onEnabledChange,
		onBulkEnable,
		onBulkCheck,
		onBulkRemove,
		onMoveTitles,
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
				{installedCount > 0 && (
					<UpdatesStrip
						mode={mode}
						className="mt-3"
						repoCount={repoCount}
						sources={sources}
						onSeeThem={(): void => onTabChange("available")}
						onOpenAvailable={(): void => onTabChange("available")}
					/>
				)}
				{installedCount === 0 || showEmpty ? (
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
						onMoveTitles={onMoveTitles}
					/>
				)}
			</Tabs.Content>
			<Tabs.Content value="available">
				<UpdatesStrip mode={mode} className="mt-3 mb-2" repoCount={repoCount} sources={sources} onOpenAvailable={(): void => onTabChange("available")} />
				<AvailableTab repoCount={repoCount} onAddRepository={onAddRepository} onInstalled={onSourcesChanged} />
			</Tabs.Content>
			<Tabs.Content value="repos">
				<ReposTab mode={mode} repos={repos} sources={sources} onChanged={onReposChanged} onOpenAvailable={(): void => onTabChange("available")} />
			</Tabs.Content>
		</Tabs>
	);
}
