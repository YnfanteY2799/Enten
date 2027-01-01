import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import FollowingHero from "./FollowingHero.tsx";
import PeopleTab from "./people/PeopleTab.tsx";
import WaitingBand from "./WaitingBand.tsx";
import FreshBand from "./FreshBand.tsx";
import RadarTab from "./RadarTab.tsx";
import RuleRows from "./RuleRows.tsx";
import WeekInk from "./WeekInk.tsx";

import type { FollowingModel } from "../utils/useFollowing.ts";
import type { Edited } from "./rule/RuleEditor.tsx";
import type { Mode } from "@/types/common.ts";
import type { ReactNode } from "react";

const TABS = ["week", "rules", "radar", "people"] as const;
/** Without a rule there is no week and no list of them. */
const TABS_WITHOUT_RULES: ReadonlyArray<(typeof TABS)[number]> = ["people", "radar"];
const TRIGGER_CLASS = "rounded-full px-3 py-2 text-[15px] font-medium aria-selected:font-semibold";

type FollowingTabsProps = {
	mode: Mode;
	now: number;
	rows: NonNullable<FollowingModel["rows"]>;
	overview: NonNullable<FollowingModel["overview"]>;
	following: FollowingModel;
	onLog: (series: { seriesId: number; name: string }) => void;
	onEdit: (edited: Edited) => void;
};

/**
 * The series that are followed: the next one out, what waits for an answer, what is new, and the tabs with the rest.
 *
 * Trap: the tab lives in the address (`?tab=`), so Back and links keep it.
 *
 * @example
 * ```tsx
 * <FollowingTabs mode="anime" now={now} rows={rows} overview={overview} following={following} onLog={openLog} onEdit={openRule} />
 * ```
 */
export default function FollowingTabs({ mode, now, rows, overview, following, onLog, onEdit }: FollowingTabsProps): ReactNode {
	// Hooks
	const t = useT();
	const [params, patchParams] = useUrlParams();

	// Constants
	const { base } = following;
	const hasRules = rows.length > 0;
	const tabs = hasRules ? TABS : TABS_WITHOUT_RULES;
	const tab = tabs.find((one) => one === params.get("tab")) ?? tabs[0] ?? "week";
	const fresh = new Set(overview.fresh.map(({ decision: { seriesId, unit } }) => `${String(seriesId)}:${String(unit?.number ?? null)}`));

	return (
		<>
			{hasRules && <FollowingHero key={mode} mode={mode} now={now} rows={rows} first={overview.next} base={base} />}
			{overview.waiting.length > 0 && <WaitingBand waiting={overview.waiting} rows={rows} answering={following.answering} onAnswer={following.answer} />}
			{overview.fresh.length > 0 && <FreshBand mode={mode} fresh={overview.fresh} onSeen={following.markSeen} />}
			<Tabs lazy variant="underline" size="sm" value={tab} onValueChange={(next): void => patchParams({ tab: next === tabs[0] ? null : next })}>
				<Tabs.List aria-label={t("nav.following")} className="max-w-full [scrollbar-width:none] gap-1 overflow-x-auto border-b-0">
					{tabs.map((one) => (
						<Tabs.Trigger key={one} value={one} indicatorClassName="h-[3px] rounded-full bg-primary" className={TRIGGER_CLASS}>
							{t(`following.tab.${one}`)}
							{one === "rules" && <span className="ml-1.5 text-[13px] text-muted-foreground tabular-nums">{rows.length}</span>}
						</Tabs.Trigger>
					))}
				</Tabs.List>
				<Tabs.Content value="week" className="pt-4">
					<WeekInk mode={mode} now={now} items={overview.week} fresh={fresh} />
				</Tabs.Content>
				<Tabs.Content value="rules" className="pt-4">
					{base && (
						<RuleRows
							now={now}
							mode={mode}
							rows={rows}
							base={base}
							onRest={following.rest}
							onUnfollow={following.unfollow}
							onLog={({ rule, series }): void => onLog({ seriesId: rule.seriesId, name: series.title })}
							onEdit={({ rule, series, next }): void => onEdit({ seriesId: rule.seriesId, name: series.title, next })}
						/>
					)}
				</Tabs.Content>
				<Tabs.Content value="radar" className="pt-4">
					<RadarTab key={mode} mode={mode} now={now} />
				</Tabs.Content>
				<Tabs.Content value="people" className="pt-4">
					<PeopleTab key={mode} mode={mode} now={now} />
				</Tabs.Content>
			</Tabs>
		</>
	);
}
