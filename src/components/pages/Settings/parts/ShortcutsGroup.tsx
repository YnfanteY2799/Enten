import { desktopRegisterShortcuts, desktopStatus } from "@/api/Desktop/index.ts";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

/**
 * Settings → General → Global shortcuts (F107). Conflicts surface as a hint under the switch.
 *
 * @example
 * ```tsx
 * <ShortcutsGroup />
 * ```
 */
export default function ShortcutsGroup(): ReactNode {
	// State
	const [conflict, setConflict] = useState<string>("");

	// Hooks
	const t = useT();
	const { value: desktop, ready, patch } = useSettingsSlice("desktop");

	// Memoized Functions
	const apply = useCallback(
		(enabled: boolean): void => {
			const shortcuts = { enabled, show: desktop.shortcuts.show, pauseAll: desktop.shortcuts.pauseAll };
			patch({ shortcuts });
			if (!isTauriRuntime()) return;
			void (enabled ? desktopRegisterShortcuts({ show: shortcuts.show, pauseAll: shortcuts.pauseAll }) : desktopRegisterShortcuts(null)).then((result) => {
				setConflict(result.conflict ?? "");
				if (!result.registered && enabled) {
					patch({ shortcuts: { ...shortcuts, enabled: false } });
				}
			});
		},
		[desktop.shortcuts, patch],
	);

	// Effects
	useEffect(() => {
		let cancelled = false;
		void desktopStatus()
			.then((status) => {
				if (cancelled) return;
				patch({
					shortcuts: {
						enabled: status.shortcuts.registered,
						show: status.shortcuts.show || "CommandOrControl+Alt+E",
						pauseAll: status.shortcuts.pauseAll || "CommandOrControl+Alt+P",
					},
				});
			})
			.catch(() => {
				/* browser preview */
			});
		return (): void => {
			cancelled = true;
		};
	}, [patch]);

	return (
		<>
			<SettingGroupTitle>{t("settings.general.group.shortcuts")}</SettingGroupTitle>
			<SettingRow title={t("settings.general.shortcuts")} hint={conflict || t("settings.general.shortcutsHint", { show: "Ctrl+Alt+E", pause: "Ctrl+Alt+P" })}>
				<Switch
					disabled={!ready}
					checked={desktop.shortcuts.enabled}
					ariaLabel={t("settings.general.shortcuts")}
					onCheckedChange={(next): void => apply(next)}
				/>
			</SettingRow>
		</>
	);
}
