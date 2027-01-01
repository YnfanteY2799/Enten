import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import Tabs from "@/components/ui/animated/layout/tabs/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useUrlParams from "@/utils/hooks/useUrlParams.ts";
import { CalendarPlusIcon, MagnifyingGlassIcon, UsersThreeIcon } from "@phosphor-icons/react";
import KaomojiEmpty from "@/components/ui/KaomojiEmpty.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import PageShell from "@/components/ui/Shell/Page.tsx";
import FormError from "@/components/ui/FormError.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import useNow from "@/components/pages/Home/utils/useNow.ts";
import { useState, type ReactNode } from "react";
import useFollowing from "./utils/useFollowing.ts";
import usePersonFollows from "./utils/usePersonFollows.ts";
import useGroups from "./utils/useGroups.ts";
import { MINUTE } from "./utils/agenda.ts";
import { Link } from "react-router";

import RuleEditor, { type Edited } from "./parts/rule/RuleEditor.tsx";
import PeopleTab from "./parts/people/PeopleTab.tsx";
import FollowingHeader from "./parts/FollowingHeader.tsx";
import FollowingHero from "./parts/FollowingHero.tsx";
import LogDialog from "./parts/rule/LogDialog.tsx";
import WaitingBand from "./parts/WaitingBand.tsx";
import FreshBand from "./parts/FreshBand.tsx";
import RadarTab from "./parts/RadarTab.tsx";
import RuleRows from "./parts/RuleRows.tsx";
import WeekInk from "./parts/WeekInk.tsx";

const TABS = ["week", "rules", "radar", "people"] as const;
/** Without a rule there is no week and no list of them. */
const TABS_WITHOUT_RULES: ReadonlyArray<(typeof TABS)[number]> = ["people", "radar"];
const TRIGGER_CLASS = "rounded-full px-3 py-2 text-[15px] font-medium aria-selected:font-semibold";
const ACTION = cn(
	FOCUS_RING,
	"inline-flex h-10 items-center gap-2 rounded-full border border-border px-5 text-[13.5px] font-medium transition-colors hover:bg-foreground/5",
);

type Open<T> = { one: T; open: boolean };

/**
 * Following (F10, F25, F116): what comes out next of the series that are followed, what waits for the user, what is new, the week, the rules,
 * the radar, and the groups and people. Contract: `docs/reference/trackers-rules.md` §9.
 *
 * Trap: the tab lives in the address (`?tab=`), so Back and links keep it.
 *
 * @example
 * ```tsx
 * <Route path="/Following" element={<FollowingPage />} />
 * ```
 */
export default function FollowingPage(): ReactNode {
	// State
	// Kept while it closes, so the dialog does not go empty on its way out.
	const [edited, setEdited] = useState<Open<Edited> | null>(null);
	const [logged, setLogged] = useState<Open<{ seriesId: number; name: string }> | null>(null);

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const now = useNow(MINUTE);
	const following = useFollowing(mode);
	const { main } = useSettingsSlice("trackers").value;
	const { groups } = useGroups(mode);
	const { people } = usePersonFollows(mode);
	const [params, patchParams] = useUrlParams();
	useAmbientFocus(null, "calm");

	// Constants
	/** Of manga, and in Local, the Calendar only has what is the user's already. */
	const offers = mode === "anime" && main !== "local";
	const { overview, rows, base, error } = following;
	const known = overview && rows && groups && people;
	const hasRules = Boolean(rows?.length);
	const hasGroups = Boolean(groups?.length);
	const tabs = hasRules ? TABS : TABS_WITHOUT_RULES;
	const tab = tabs.find((one) => one === params.get("tab")) ?? tabs[0] ?? "week";
	const nothing = !hasRules && !hasGroups && !people?.length && params.get("tab") !== "people";
	const fresh = new Set((overview?.fresh ?? []).map(({ decision: { seriesId, unit } }) => `${String(seriesId)}:${String(unit?.number ?? null)}`));

	return (
		<PageShell data-page="following">
			<PageShell.Item>
				<FollowingHeader
					mode={mode}
					now={now}
					count={rows?.length ?? null}
					onRun={following.runNow}
					offers={offers}
					looks={hasRules || hasGroups}
					looking={following.looking}
					lastLookAt={overview?.lastLookAt ?? null}
				/>
			</PageShell.Item>
			<PageShell.Item className="flex flex-col gap-7">
				{error && !known && (
					<div className="flex flex-wrap items-center gap-3">
						<FormError>{error}</FormError>
						<Button type="button" variant="outline" onClick={following.retry} className="h-8 rounded-full px-4 text-[13px]">
							{t("following.retry")}
						</Button>
					</div>
				)}
				{!known && !error && <div aria-hidden className="h-76 rounded-3xl bg-foreground/4" />}
				{known && nothing && (
					<KaomojiEmpty
						key={mode}
						kind="following"
						mascot="posting"
						line={t("following.empty", { mode })}
						hint={t("following.empty.hint", { mode })}
						action={
							<div className="flex flex-wrap justify-center gap-2">
								{offers && (
									<Link to="/Calendar?list=all" className={ACTION}>
										<CalendarPlusIcon aria-hidden weight="bold" className="size-3.5" />
										{t("following.fromCalendar")}
									</Link>
								)}
								<Link to="/Search" className={ACTION}>
									<MagnifyingGlassIcon aria-hidden weight="bold" className="size-3.5" />
									{t("following.empty.search")}
								</Link>
								<Link to="/Following?tab=people" className={ACTION}>
									<UsersThreeIcon aria-hidden weight="bold" className="size-3.5" />
									{t("following.tab.people")}
								</Link>
							</div>
						}
					/>
				)}
				{known && !nothing && (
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
										onLog={({ rule, series }): void => setLogged({ one: { seriesId: rule.seriesId, name: series.title }, open: true })}
										onEdit={({ rule, series, next }): void => setEdited({ one: { seriesId: rule.seriesId, name: series.title, next }, open: true })}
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
				)}
			</PageShell.Item>
			{edited && (
				<RuleEditor mode={mode} open={edited.open} edited={edited.one} key={edited.one.seriesId} onClose={(): void => setEdited({ ...edited, open: false })} />
			)}
			{logged && (
				<LogDialog
					mode={mode}
					open={logged.open}
					name={logged.one.name}
					seriesId={logged.one.seriesId}
					onClose={(): void => setLogged({ ...logged, open: false })}
				/>
			)}
		</PageShell>
	);
}
