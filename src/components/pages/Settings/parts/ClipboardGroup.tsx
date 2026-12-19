import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { clipboardWatch } from "@/api/Desktop/index.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

import type { ReactNode } from "react";

/**
 * Settings → General → Clipboard magnets (F106). Off by default; nothing is stored.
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
			<SettingGroupTitle>{t("settings.general.group.clipboard")}</SettingGroupTitle>
			<SettingRow title={t("settings.general.clipboard")} hint={t("settings.general.clipboardHint")}>
				<Switch disabled={!ready} checked={intake.clipboard} ariaLabel={t("settings.general.clipboard")} onCheckedChange={onToggle} />
			</SettingRow>
		</>
	);
}
