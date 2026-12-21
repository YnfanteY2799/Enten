import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { clipboardWatch } from "@/api/Desktop/index.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";

import type { ReactNode } from "react";

/**
 * Settings → General → Adding downloads: clipboard magnets (F106, off by default; nothing is stored) and drop anywhere (F171).
 *
 * @example
 * ```tsx
 * <ClipboardGroup />
 * ```
 */
export default function ClipboardGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value: intake, ready, patch } = useSettingsSlice("intake");

	// Functions
	function onToggle(next: boolean): void {
		patch({ clipboard: next });
		if (isTauriRuntime()) {
			void clipboardWatch(next).catch(() => {
				/* ignore */
			});
		}
	}

	return (
		<>
			<SettingGroupTitle>{t("settings.general.group.intake")}</SettingGroupTitle>
			<SwitchRow
				title={t("settings.general.clipboard")}
				hint={t("settings.general.clipboardHint")}
				disabled={!ready}
				checked={intake.clipboard}
				onChange={onToggle}
			/>
			<SwitchRow
				title={t("settings.general.dropAnywhere")}
				hint={t("settings.general.dropAnywhereHint")}
				disabled={!ready}
				checked={intake.dropAnywhere}
				onChange={(next): void => patch({ dropAnywhere: next })}
			/>
		</>
	);
}
