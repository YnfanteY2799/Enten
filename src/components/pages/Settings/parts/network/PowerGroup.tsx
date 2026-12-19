import { useSettingsSlice, type PowerAction } from "@/stores/settingsStore.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import NumberStepper from "@/components/ui/settings/NumberStepper.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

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

			<SettingRow title={t("settings.network.power.onBattery")} hint={t("settings.network.power.onBatteryHint")}>
				<Segmented
					aria-label={t("settings.network.power.onBattery")}
					value={power.onBattery}
					disabled={!ready}
					onValueChange={(next): void => patch({ onBattery: next })}
					options={ACTION_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
				/>
			</SettingRow>

			<SettingRow title={t("settings.network.power.onMetered")} hint={t("settings.network.power.onMeteredHint")}>
				<Segmented
					disabled={!ready}
					value={power.onMetered}
					aria-label={t("settings.network.power.onMetered")}
					onValueChange={(next): void => patch({ onMetered: next })}
					options={ACTION_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
				/>
			</SettingRow>

			<SettingRow title={t("settings.network.power.throttlePct")} hint={t("settings.network.power.throttlePctHint")}>
				<NumberStepper
					unit="%"
					min={5}
					max={90}
					step={5}
					value={power.throttlePct}
					disabled={!ready || !throttling}
					ariaLabel={t("settings.network.power.throttlePct")}
					onChange={(throttlePct): void => patch({ throttlePct })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.network.power.resumeOnPower")} hint={t("settings.network.power.resumeOnPowerHint")}>
				<Switch
					disabled={!ready}
					checked={power.resumeOnPower}
					ariaLabel={t("settings.network.power.resumeOnPower")}
					onCheckedChange={(next): void => patch({ resumeOnPower: next })}
				/>
			</SettingRow>
		</>
	);
}
