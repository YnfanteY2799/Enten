import { useSettingsSlice, type BandwidthPrefs } from "@/stores/settingsStore.ts";
import ScheduleWeekButton from "./ScheduleWeekButton.tsx";
import usePowerStatus from "../utils/usePowerStatus.ts";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import PowerLine from "./PowerLine.tsx";

import type { ReactNode } from "react";

type Skip = NonNullable<BandwidthPrefs["override"]>["kind"];

const HOUR_MS = 60 * 60 * 1000;
const BUTTON = cn(
	FOCUS_RING,
	"inline-flex h-7 shrink-0 items-center rounded-full bg-foreground/8 px-3 text-[12.5px] font-medium transition-colors hover:bg-foreground/15 disabled:pointer-events-none disabled:opacity-50",
);

function endOf(kind: Skip): number {
	if (kind === "hour") return Date.now() + HOUR_MS;
	const next = new Date();
	next.setDate(next.getDate() + 1);
	return next.setHours(6, 0, 0, 0);
}

/**
 * What decides the speed, with "not now" beside it while that is the week, and the way to the week (F29).
 *
 * Trap: *Full speed* skips only the week. Battery, a metered network and Gaming mode still count, so the buttons are not there for those.
 *
 * @example
 * ```tsx
 * <ScheduleChips />
 * ```
 */
export default function ScheduleChips(): ReactNode {
	// Hooks
	const t = useT();
	const power = usePowerStatus();
	const { ready, patch } = useSettingsSlice("bandwidth");

	// Constants
	const skipped = power !== null && power.weekSkippedUntil !== null;

	// Functions
	function renderSkip(kind: Skip, labelKey: string): ReactNode {
		return (
			<button type="button" disabled={!ready} className={BUTTON} onClick={(): void => patch({ override: { kind, until: endOf(kind) } })}>
				{t(labelKey)}
			</button>
		);
	}

	return (
		<div data-schedule className="flex flex-wrap items-center gap-1.5">
			<span className="mr-1.5">
				<PowerLine />
			</span>
			{skipped && (
				<button type="button" disabled={!ready} className={BUTTON} onClick={(): void => patch({ override: null })}>
					{t("downloads.controls.backToSchedule")}
				</button>
			)}
			{!skipped && power?.reason === "week" && (
				<>
					{renderSkip("hour", "downloads.controls.overrideHour")}
					{renderSkip("tomorrow", "downloads.controls.overrideTomorrow")}
				</>
			)}
			<ScheduleWeekButton />
		</div>
	);
}
