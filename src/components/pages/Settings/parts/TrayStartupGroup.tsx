import { desktopSetAutostart, desktopStatus } from "@/api/Desktop/index.ts";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";

/**
 * Settings → General → Tray & startup (F97 + F105).
 *
 * Trap: when the OS has no tray, tray switches stay off; autostart still works without a tray.
 *
 * @example
 * ```tsx
 * <TrayStartupGroup />
 * ```
 */
export default function TrayStartupGroup(): ReactNode {
	// State
	const [trayAvailable, setTrayAvailable] = useState<boolean>(true);

	// Hooks
	const t = useT();
	const { value: desktop, ready, patch } = useSettingsSlice("desktop");

	// Memoized Functions
	const setAutostart = useCallback(
		(enabled: boolean, hidden: boolean): void => {
			patch({ autostart: enabled, autostartTray: hidden });
			if (!isTauriRuntime()) return;
			void desktopSetAutostart(enabled, hidden).catch(() => {
				/* OS denied — leave local patch; next open reloads from status */
			});
		},
		[patch],
	);

	// Effects
	useEffect(() => {
		let cancelled = false;
		void desktopStatus()
			.then((status) => {
				if (cancelled) return;
				setTrayAvailable(status.trayAvailable);
				patch({ autostart: status.autostart });
			})
			.catch(() => {
				if (!cancelled) setTrayAvailable(false);
			});
		return (): void => {
			cancelled = true;
		};
	}, [patch]);

	// Constants
	const trayOn = trayAvailable && desktop.tray;
	const closeDisabled = !ready || !trayOn;

	return (
		<>
			<SettingGroupTitle>{t("settings.general.group.tray")}</SettingGroupTitle>

			{!trayAvailable && <p className="text-sm text-muted-foreground">{t("settings.general.trayUnavailable")}</p>}

			<SettingRow title={t("settings.general.tray")} hint={t("settings.general.trayHint")}>
				<Switch
					checked={trayOn}
					disabled={!ready || !trayAvailable}
					ariaLabel={t("settings.general.tray")}
					onCheckedChange={(next): void => patch({ tray: next })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.general.closeToTray")} hint={t("settings.general.closeToTrayHint")}>
				<Switch
					disabled={closeDisabled}
					checked={trayOn && desktop.closeToTray}
					ariaLabel={t("settings.general.closeToTray")}
					onCheckedChange={(next): void => patch({ closeToTray: next })}
				/>
			</SettingRow>

			<SettingRow title={t("settings.general.autostart")} hint={t("settings.general.autostartHint")}>
				<Switch
					disabled={!ready}
					checked={desktop.autostart}
					ariaLabel={t("settings.general.autostart")}
					onCheckedChange={(next): void => setAutostart(next, desktop.autostartTray)}
				/>
			</SettingRow>

			<SettingRow title={t("settings.general.autostartTray")} hint={t("settings.general.autostartTrayHint")}>
				<Switch
					disabled={!ready || !desktop.autostart}
					checked={desktop.autostart && desktop.autostartTray}
					ariaLabel={t("settings.general.autostartTray")}
					onCheckedChange={(next): void => setAutostart(desktop.autostart, next)}
				/>
			</SettingRow>
		</>
	);
}
