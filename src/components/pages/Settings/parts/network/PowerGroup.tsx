import { useSettingsSlice, type PowerAction } from "@/stores/settingsStore.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";

import type { ReactNode } from "react";

const ACTION_OPTIONS: Array<{ value: PowerAction; labelKey: string }> = [
	{ value: "none", labelKey: "settings.network.power.action.none" },
	{ value: "throttle", labelKey: "settings.network.power.action.throttle" },
	{ value: "pause", labelKey: "settings.network.power.action.pause" },
];

/**
 * Laptop & metered rows: what to do on battery and on a metered link, how hard to slow down, and whether to restore on power.
 *
 * Trap: the backend clamps `throttlePct` to 5–90, so the stepper uses the same range.
 *
 * @example
 * ```tsx
 * <PowerGroup />
 * ```
 */
export default function PowerGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value: power, ready, patch } = useSettingsSlice("power");

	// Constants
	const throttling = power.onBattery === "throttle" || power.onMetered === "throttle";

	return (
		<>
			<SettingGroupTitle>{t("settings.network.group.power")}</SettingGroupTitle>

			<SegmentedRow
				title={t("settings.network.power.onBattery")}
				hint={t("settings.network.power.onBatteryHint")}
				value={power.onBattery}
				disabled={!ready}
				onChange={(next): void => patch({ onBattery: next })}
				options={ACTION_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
			/>

			<SegmentedRow
				title={t("settings.network.power.onMetered")}
				hint={t("settings.network.power.onMeteredHint")}
				disabled={!ready}
				value={power.onMetered}
				onChange={(next): void => patch({ onMetered: next })}
				options={ACTION_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
			/>

			<StepperRow
				title={t("settings.network.power.throttlePct")}
				hint={t("settings.network.power.throttlePctHint")}
				unit="%"
				min={5}
				max={90}
				step={5}
				value={power.throttlePct}
				disabled={!ready || !throttling}
				onChange={(throttlePct): void => patch({ throttlePct })}
			/>

			<SwitchRow
				title={t("settings.network.power.resumeOnPower")}
				hint={t("settings.network.power.resumeOnPowerHint")}
				disabled={!ready}
				checked={power.resumeOnPower}
				onChange={(next): void => patch({ resumeOnPower: next })}
			/>
		</>
	);
}
