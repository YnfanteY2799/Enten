import AdapterRow from "@/components/ui/settings/AdapterRow.tsx";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * VPN guard rows: kill switch, which adapter to bind, and what the guard does on return / at launch.
 *
 * @example
 * ```tsx
 * <VpnGuardGroup />
 * ```
 */
export default function VpnGuardGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value: downloads, ready, patch } = useSettingsSlice("downloads");

	return (
		<>
			<SettingGroupTitle>{t("settings.network.group.vpn")}</SettingGroupTitle>

			<SwitchRow
				title={t("settings.network.vpn.killSwitch")}
				hint={t("settings.network.vpn.killSwitchHint")}
				disabled={!ready}
				checked={downloads.killSwitch}
				onChange={(next): void => patch({ killSwitch: next })}
			/>

			<AdapterRow disabled={!ready} value={downloads.bindInterface} onChange={(bindInterface): void => patch({ bindInterface })} />

			<SwitchRow
				title={t("settings.network.vpn.autoResume")}
				hint={t("settings.network.vpn.autoResumeHint")}
				disabled={!ready || !downloads.killSwitch}
				checked={downloads.guardAutoResume}
				onChange={(next): void => patch({ guardAutoResume: next })}
			/>

			<SwitchRow
				title={t("settings.network.vpn.blockStart")}
				hint={t("settings.network.vpn.blockStartHint")}
				checked={downloads.guardBlockStart}
				disabled={!ready || !downloads.killSwitch}
				onChange={(next): void => patch({ guardBlockStart: next })}
			/>
		</>
	);
}
