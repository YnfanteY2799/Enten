import usePowerStatus from "@/components/pages/Downloads/utils/usePowerStatus.ts";
import { useSettingsSlice, type GamingAction } from "@/stores/settingsStore.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { limitLabel } from "@/components/pages/Downloads/utils/limits.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/** KiB/s, the same choices as the menu beside the switch on the Downloads page. */
const SPEEDS: ReadonlyArray<number> = [512, 1024, 2048, 5120];

/**
 * Gaming mode and *Only download while idle*: the two switches under the river on the Downloads page, with what they do.
 *
 * Trap: where the system cannot tell idle time (everything but Windows for now), the idle switch is shown off and disabled with a sentence,
 * never silently ignored (`download-controls.md` §6).
 *
 * @example
 * ```tsx
 * <GamingIdleGroup />
 * ```
 */
export default function GamingIdleGroup(): ReactNode {
	// Hooks
	const t = useT();
	const power = usePowerStatus();
	const { value: bandwidth, ready, patch } = useSettingsSlice("bandwidth");

	// Constants
	const idleUnknown = power !== null && !power.idleSupported;

	return (
		<>
			<SettingGroupTitle>{t("settings.downloads.group.gaming")}</SettingGroupTitle>

			<SwitchRow
				title={t("downloads.controls.gaming")}
				hint={t("settings.downloads.gamingHint")}
				checked={bandwidth.gamingMode}
				disabled={!ready}
				onChange={(gamingMode): void => patch({ gamingMode })}
			/>

			<SegmentedRow<GamingAction>
				title={t("downloads.gaming.title")}
				value={bandwidth.gamingAction}
				disabled={!ready}
				onChange={(gamingAction): void => patch({ gamingAction })}
				options={[
					{ value: "limit", label: t("settings.downloads.gamingSlow") },
					{ value: "pause", label: t("downloads.gaming.pause") },
				]}
			/>

			<SegmentedRow
				title={t("settings.downloads.gamingSpeed")}
				hint={t("settings.downloads.gamingSpeedHint")}
				value={String(bandwidth.gamingLimitKbps)}
				disabled={!ready || bandwidth.gamingAction === "pause"}
				onChange={(next): void => patch({ gamingLimitKbps: Number(next) })}
				options={SPEEDS.map((kbps) => ({ value: String(kbps), label: t("downloads.controls.mbps", { n: limitLabel(kbps) }) }))}
			/>

			<SwitchRow
				title={t("downloads.controls.idleOnly")}
				hint={idleUnknown ? t("downloads.controls.idleUnsupported") : t("downloads.controls.idleHint", { min: bandwidth.idleAfterMin })}
				checked={bandwidth.idleOnly}
				disabled={!ready || (idleUnknown && !bandwidth.idleOnly)}
				onChange={(idleOnly): void => patch({ idleOnly })}
			/>

			<StepperRow
				title={t("settings.downloads.idleAfter")}
				unit="min"
				min={1}
				max={60}
				step={1}
				value={bandwidth.idleAfterMin}
				disabled={!ready || !bandwidth.idleOnly}
				onChange={(idleAfterMin): void => patch({ idleAfterMin })}
			/>
		</>
	);
}
