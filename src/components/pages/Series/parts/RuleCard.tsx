import {
	ArrowsClockwiseIcon,
	BellSimpleIcon,
	DotsThreeIcon,
	HardDrivesIcon,
	ListMagnifyingGlassIcon,
	PauseIcon,
	PencilSimpleIcon,
	PlayIcon,
	SpinnerGapIcon,
	XIcon,
} from "@phosphor-icons/react";
import { momentText, needSpace, newest, ruleText, whyText } from "@/components/pages/Following/utils/words.ts";
import { MENU_POPUP, MenuItem, MenuRule } from "@/components/pages/Downloads/parts/RowMenuKit.tsx";
import BackupNote from "@/components/pages/Following/parts/BackupNote.tsx";
import LogDialog from "@/components/pages/Following/parts/rule/LogDialog.tsx";
import { effective } from "@/components/pages/Following/utils/prefs.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { useState, type ReactNode } from "react";
import { Menu } from "@base-ui/react/menu";
import { Link } from "react-router";
import FoldCard from "./FoldCard.tsx";

import type { RuleModel } from "@/components/pages/Following/utils/useRule.ts";
import type { SeriesPageModel } from "../utils/useSeriesPage.ts";
import type { SideColumn } from "../utils/useSideColumn.ts";
import type { RuleDecision, FollowRule } from "@/api/Rules/index.ts";

/** Questions shown at once. The others are behind *Why not?*. */
const MOST_ASKS = 5;

type RuleCardProps = { page: SeriesPageModel; side: SideColumn; follow: RuleModel; onEdit: () => void };

/** The rest that can be done with the rule. */
function RuleMenu({ rule, follow, asked }: { rule: FollowRule; follow: RuleModel; asked: boolean }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Menu.Root modal={false}>
			<Menu.Trigger
				aria-label={t("rules.moreActions")}
				className={cn(
					FOCUS_RING,
					"ml-auto grid size-9 place-items-center rounded-full text-foreground/70 transition-colors hover:bg-foreground/8 hover:text-foreground",
				)}
			>
				<DotsThreeIcon aria-hidden weight="bold" className="size-5" />
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={6} className="z-50 outline-none">
					<Menu.Popup className={MENU_POPUP}>
						{rule.enabled && asked && !follow.looking && (
							<MenuItem icon={ArrowsClockwiseIcon} onClick={follow.lookNow}>
								{t("rules.lookNow")}
							</MenuItem>
						)}
						<MenuItem icon={rule.enabled ? PauseIcon : PlayIcon} onClick={(): void => follow.rest(rule.enabled)}>
							{t(rule.enabled ? "rules.rest" : "rules.wake")}
						</MenuItem>
						<MenuRule />
						<MenuItem icon={XIcon} onClick={follow.unfollow}>
							{t("rules.unfollow")}
						</MenuItem>
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/**
 * The rule of a series beside it: the rule as a sentence, what it is doing or waiting for, and the questions it has. Nothing while the
 * series is not followed.
 *
 * @example
 * ```tsx
 * <RuleCard page={page} side={side} follow={follow} onEdit={() => setRuling(true)} />
 * ```
 */
export default function RuleCard({ page, side, follow, onEdit }: RuleCardProps): ReactNode {
	const { rule, base, log, asks, looking, answering } = follow;
	const { mode, series, counted } = page.detail;

	// State
	const [reading, setReading] = useState<boolean>(false);

	// Hooks
	const words = useIntl();
	const { value: following } = useSettingsSlice("following");

	// Constants
	const { t, intl } = words;

	if (!rule || !base) return null;

	const { nextAiring } = series;
	const next = nextAiring ? { kind: counted, number: nextAiring.unit } : null;
	const waits = newest(log).filter(({ decision, until }) => decision === "wait" && until !== null && until > Date.now());
	// The log keeps what was said for two weeks, also when the user got it in another way meanwhile.
	const isHere = ({ unit }: RuleDecision): boolean =>
		page.detail.units.some((one) => one.kind === unit?.kind && one.number === unit.number && one.state !== "missing" && one.state !== "upcoming");
	const short = rule.enabled ? needSpace(log).filter((one) => !isHere(one)) : [];
	const last = log.find(({ decision }) => decision === "grab" || decision === "upgrade");
	const asked = page.sources.length > 0;

	// Functions
	function unitOf({ unit }: RuleDecision): string {
		return unit ? t("series.unit", { kind: unit.kind, n: unit.number }) : "";
	}

	function stateText(): string {
		if (!rule?.enabled) return t("rules.state.resting");
		if (!asked) return t("rules.state.noSources", { mode });
		if (looking) return t("rules.state.looking");
		if (last) return t(`rules.state.${last.decision === "upgrade" ? "better" : "took"}`, { unit: unitOf(last), when: momentText(last.at, intl) });
		const isQuiet = waits.length + short.length + asks.length === 0;
		return t(isQuiet ? "rules.state.quiet" : "rules.state.every", { n: following.checkEveryMin });
	}

	function summaryText(): string {
		const [first] = waits;
		if (asks.length > 0) return t("rules.asks", { count: asks.length });
		if (short.length > 0) return t("rules.space.short");
		return first ? t("rules.waits.short", { when: momentText(first.until ?? 0, intl) }) : state;
	}

	const state = stateText();
	return (
		<>
			<FoldCard id="rule" side={side} icon={BellSimpleIcon} title={t("rules.card")} summary={summaryText()}>
				<div data-rule-card className="flex flex-col gap-3">
					<p className="text-[14.5px] leading-relaxed font-medium text-pretty">{ruleText(effective(rule.prefs, base), mode, next, t)}</p>
					{waits.map((one) => (
						<p key={one.id} data-rule-wait className="text-[13.5px] leading-snug text-pretty">
							{t("rules.waits", { unit: unitOf(one), group: one.group ?? t("rules.noGroup"), when: momentText(one.until ?? 0, intl) })}
						</p>
					))}
					{short[0] && (
						<p data-rule-space className="flex items-start gap-2 text-[13.5px] leading-snug text-pretty">
							<HardDrivesIcon aria-hidden weight="bold" className="mt-0.5 size-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
							{t("rules.space", { count: short.length, unit: unitOf(short[0]), mode })}
						</p>
					)}
					<p role="status" className="flex items-center gap-2 text-[13.5px] leading-snug text-pretty text-muted-foreground">
						{looking && <SpinnerGapIcon aria-hidden weight="bold" className="size-3.5 shrink-0 motion-safe:animate-spin" />}
						{state}
					</p>
					{follow.onBackup && <BackupNote mode={mode} rule={rule} />}
					{!asked && (
						<Link to="/Sources" className={cn(FOCUS_RING, "self-start rounded-md text-[13.5px] font-semibold text-primary")}>
							{t("rules.state.openSources")}
						</Link>
					)}
					{asks.length > 0 && (
						<ul aria-label={t("rules.asks", { count: asks.length })} className="m-0 flex list-none flex-col gap-2 p-0">
							{asks.slice(0, MOST_ASKS).map((one) => (
								<li key={one.id} data-rule-ask className="rounded-[16px] bg-foreground/5 p-3">
									<p className="text-[14px] font-semibold tabular-nums">
										{unitOf(one)}
										{one.group && <span className="font-medium"> · {one.group}</span>}
									</p>
									<p className="mt-0.5 text-[13px] leading-snug text-pretty text-foreground/80">{whyText(one, words)}</p>
									<p title={one.title} className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
										{one.title}
									</p>
									<div className="mt-2.5 flex gap-2">
										<Button
											type="button"
											disabled={answering !== null}
											onClick={(): void => follow.answer(one, true)}
											className="h-8 rounded-full px-4 text-[13px]"
										>
											{t(answering === one.id ? "rules.answer.busy" : "rules.answer.get")}
										</Button>
										<Button
											type="button"
											variant="ghost"
											disabled={answering !== null}
											onClick={(): void => follow.answer(one, false)}
											className="h-8 rounded-full px-4 text-[13px]"
										>
											{t("rules.answer.no")}
										</Button>
									</div>
								</li>
							))}
						</ul>
					)}
					<div className="flex flex-wrap items-center gap-2">
						<Button type="button" variant="outline" onClick={onEdit} className="h-9 rounded-full px-4 text-[13px]">
							<PencilSimpleIcon aria-hidden weight="bold" className="size-4" />
							{t("rules.change")}
						</Button>
						<Button type="button" variant="ghost" onClick={(): void => setReading(true)} className="h-9 rounded-full px-4 text-[13px]">
							<ListMagnifyingGlassIcon aria-hidden weight="bold" className="size-4" />
							{t("rules.log.title")}
						</Button>
						<RuleMenu rule={rule} follow={follow} asked={asked} />
					</div>
				</div>
			</FoldCard>
			<LogDialog mode={mode} open={reading} name={series.title} seriesId={series.seriesId ?? 0} onClose={(): void => setReading(false)} />
		</>
	);
}
