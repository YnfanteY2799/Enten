import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SettingSection from "../parts/SettingSection.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";

import type { ReactNode } from "react";

type DevicesSectionProps = { title: string; mark: string };

/**
 * Settings → Devices (F92): phone remote and remote engines land later (F41 / F62).
 * Rows exist so the group is real; switches stay off until those milestones.
 *
 * @example
 * ```tsx
 * <DevicesSection title="Devices" mark="端末" />
 * ```
 */
export default function DevicesSection({ title, mark }: DevicesSectionProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<SettingSection title={title} mark={mark}>
			<SettingGroupTitle>{t("settings.devices.groupPhone")}</SettingGroupTitle>
			<SwitchRow
				title={t("settings.devices.phoneRemote")}
				hint={t("settings.devices.phoneRemoteHint")}
				disabled
				checked={false}
				onChange={(): void => undefined}
			/>

			<SettingGroupTitle>{t("settings.devices.groupEngine")}</SettingGroupTitle>
			<SwitchRow
				title={t("settings.devices.remoteEngine")}
				hint={t("settings.devices.remoteEngineHint")}
				disabled
				checked={false}
				onChange={(): void => undefined}
			/>

			<p className="py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.devices.note")}</p>
		</SettingSection>
	);
}
