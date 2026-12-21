import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import ScheduleWeekButton from "./ScheduleWeekButton.tsx";

import type { BandwidthRule } from "../utils/useBandwidthRule.ts";
import type { ScheduleCell } from "@/types/common.ts";
import type { ReactNode } from "react";

const BUTTON =
	"inline-flex h-7 shrink-0 items-center rounded-full bg-foreground/8 px-3 text-[12.5px] font-medium transition-colors hover:bg-foreground/15 disabled:pointer-events-none disabled:opacity-50";

const RULE_KEY: Record<ScheduleCell, string> = {
	0: "downloads.schedule.full",
	1: "downloads.schedule.limited",
	2: "downloads.schedule.gaming",
};

const RULE_DOT: Record<ScheduleCell, string> = {
	0: "bg-emerald-600 dark:bg-emerald-500",
	1: "bg-sky-600 dark:bg-sky-400",
	2: "bg-amber-600 dark:bg-amber-400",
};

/**
 * The schedule as one sentence, with "not now" beside it.
 *
 * Trap: not on the page until the week editor lands (M09, F29); `PowerLine` stands in its place meanwhile.
 *
 * @example
 * ```tsx
 * <ScheduleChips rule={useBandwidthRule()} />
 * ```
 */
export default function ScheduleChips({ rule }: { rule: BandwidthRule }): ReactNode {
	// Hooks
	const { t, locale } = useIntl();

	// Constants
	const { override, enabled, ready } = rule;
	const { cell, until } = rule.window;
	const sentence = override
		? t("downloads.schedule.override", { until: untilPhrase(new Date(override.until)) })
		: !enabled
			? t("downloads.schedule.off")
			: `${t(RULE_KEY[cell])} ${until === null ? t("downloads.schedule.allWeek") : untilPhrase(until)}`;
	const dot = override ? RULE_DOT[0] : enabled ? RULE_DOT[cell] : "bg-foreground/35";

	// Functions
	function untilPhrase(date: Date): string {
		const time = date.toLocaleTimeString(locale, { hour: "numeric", minute: date.getMinutes() === 0 && locale === "en" ? undefined : "2-digit" });
		const days = calendarDaysAhead(date);
		if (days === 0) return t("downloads.schedule.untilTime", { time });
		if (days === 1) return t("downloads.schedule.untilTomorrow", { time });
		return t("downloads.schedule.untilDay", { time, day: date.toLocaleDateString(locale, { weekday: "short" }) });
	}

	return (
		<div className="flex flex-wrap items-center gap-1.5">
			<span role="status" className="mr-1.5 inline-flex items-center gap-2 text-[13px] font-medium">
				<span aria-hidden className={cn("size-1.5 rounded-full", dot)} />
				{sentence}
			</span>
			{override ? (
				<button type="button" className={BUTTON} onClick={rule.clearOverride}>
					{t("downloads.controls.backToSchedule")}
				</button>
			) : (
				enabled && (
					<>
						<button type="button" disabled={!ready} className={BUTTON} onClick={(): void => rule.startOverride("hour")}>
							{t(cell === 0 ? "downloads.schedule.ignoreHour" : "downloads.controls.overrideHour")}
						</button>
						<button type="button" disabled={!ready} className={BUTTON} onClick={(): void => rule.startOverride("tomorrow")}>
							{t("downloads.controls.overrideTomorrow")}
						</button>
					</>
				)
			)}
			<ScheduleWeekButton />
		</div>
	);
}

function calendarDaysAhead(date: Date): number {
	const today = new Date().setHours(0, 0, 0, 0);
	return Math.round((new Date(date).setHours(0, 0, 0, 0) - today) / 86_400_000);
}
