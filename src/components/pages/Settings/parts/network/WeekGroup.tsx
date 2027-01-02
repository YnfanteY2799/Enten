import { cellOf, FULL_WEEK, NIGHT_WEEK, readWeek, speedAt, weekWindow, type WeekSpeed } from "@/utils/functions/schedule.ts";
import usePowerStatus from "@/components/pages/Downloads/utils/usePowerStatus.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { untilText } from "@/components/pages/Downloads/utils/untilText.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import useUndoableSlice from "@/utils/hooks/useUndoableSlice.ts";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import WeekGrid, { SpeedMark } from "./WeekGrid.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import useNow from "@/components/pages/Home/utils/useNow.ts";
import { useState, type ReactNode } from "react";

const SPEEDS: ReadonlyArray<WeekSpeed> = ["f", "s", "p"];
const MINUTE = 60_000;
/** What the steppers of the slow hours can say, in MB/s. */
const SLOW = { min: 0.25, max: 100, step: 0.25 };

/**
 * *Speed by the hour* (F29): whether the week counts, what a slow hour lets through, and the week itself to paint.
 *
 * Trap: the week joins Gaming mode, battery and metered networks, and the strictest counts. So the sentence says what the week says, and not
 * how fast it is right now: Downloads says that.
 *
 * @example
 * ```tsx
 * <WeekGroup />
 * ```
 */
export default function WeekGroup(): ReactNode {
	// State
	const [brush, setBrush] = useState<WeekSpeed>("s");

	// Hooks
	const words = useIntl();
	const { t } = words;
	const now = useNow(MINUTE);
	const power = usePowerStatus();
	const { value: bandwidth, ready, patch } = useUndoableSlice("bandwidth", true);

	// Constants
	const week = readWeek(bandwidth.week);
	const on = bandwidth.scheduleEnabled;

	// Functions
	function sentence(): string {
		if (!on) return t("settings.week.off");
		if (power && power.weekSkippedUntil !== null) return t("settings.week.skipped", { until: untilText(power.weekSkippedUntil, words) });
		const { speed, until } = weekWindow(week, new Date(now));
		if (until === null) return t("settings.week.same", { speed: t(`settings.week.speed.${speed}`) });
		const after = weekWindow(week, until);
		return t("settings.week.now", {
			speed: t(`settings.week.speed.${speed}`).toLowerCase(),
			until: untilText(until.getTime(), words),
			next: t(`settings.week.speed.${speedAt(week, cellOf(until))}`).toLowerCase(),
			nextUntil: untilText(after.until?.getTime() ?? null, words),
		});
	}

	function renderFill(labelKey: string, next: string): ReactNode {
		return (
			<Button
				type="button"
				variant="ghost"
				disabled={!ready || week === next}
				className="h-8 rounded-full px-3.5 text-[13px]"
				onClick={(): void => patch({ week: next }, { name: t("settings.week.title"), value: t(labelKey) })}
			>
				{t(labelKey)}
			</Button>
		);
	}

	return (
		<>
			<SettingGroupTitle>{t("settings.week.title")}</SettingGroupTitle>
			<SwitchRow
				checked={on}
				disabled={!ready}
				title={t("settings.week.use")}
				hint={t("settings.week.use.hint")}
				onChange={(scheduleEnabled): void => patch({ scheduleEnabled })}
			/>
			<div data-week className="border-b border-border/50 py-4">
				<div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
					<Segmented<WeekSpeed>
						className="max-w-full [scrollbar-width:none] overflow-x-auto p-1 [--enten-focus-offset:1px]"
						value={brush}
						disabled={!ready}
						onValueChange={setBrush}
						aria-label={t("settings.week.brush")}
						options={SPEEDS.map((speed) => ({
							value: speed,
							label: (
								<span className="inline-flex items-center gap-2">
									<SpeedMark speed={speed} className="size-3.5 bg-current/20" />
									{t(`settings.week.speed.${speed}`)}
								</span>
							),
						}))}
					/>
					<div className="flex items-center gap-1">
						{renderFill("settings.week.night", NIGHT_WEEK)}
						{renderFill("settings.week.reset", FULL_WEEK)}
					</div>
				</div>
				<WeekGrid week={week} brush={brush} now={now} resting={!on} onPaint={(next): void => patch({ week: next })} />
				<p role="status" className="mt-2 text-[13px] text-foreground/85">
					{sentence()}
				</p>
				<p className="mt-0.5 text-[12.5px] text-muted-foreground">{t("settings.week.hint")}</p>
			</div>
			<StepperRow
				{...SLOW}
				unit="MB/s"
				disabled={!ready}
				title={t("settings.week.slowDown")}
				hint={t("settings.week.slowDown.hint")}
				value={bandwidth.slowDownKbps / 1024}
				onChange={(mbps): void => patch({ slowDownKbps: Math.round(mbps * 1024) })}
			/>
			<StepperRow
				{...SLOW}
				unit="MB/s"
				disabled={!ready}
				title={t("settings.week.slowUp")}
				value={bandwidth.slowUpKbps / 1024}
				onChange={(mbps): void => patch({ slowUpKbps: Math.round(mbps * 1024) })}
			/>
		</>
	);
}
