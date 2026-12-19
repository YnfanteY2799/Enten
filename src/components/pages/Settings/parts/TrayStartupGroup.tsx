import { desktopSetAutostart, desktopStatus } from "@/api/Desktop/index.ts";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";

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

			<SwitchRow
				title={t("settings.general.tray")}
				hint={t("settings.general.trayHint")}
				checked={trayOn}
				disabled={!ready || !trayAvailable}
				onChange={(next): void => patch({ tray: next })}
			/>

			<SwitchRow
				title={t("settings.general.closeToTray")}
				hint={t("settings.general.closeToTrayHint")}
				disabled={closeDisabled}
				checked={trayOn && desktop.closeToTray}
				onChange={(next): void => patch({ closeToTray: next })}
			/>

			<SwitchRow
				title={t("settings.general.autostart")}
				hint={t("settings.general.autostartHint")}
				disabled={!ready}
				checked={desktop.autostart}
				onChange={(next): void => setAutostart(next, desktop.autostartTray)}
			/>

			<SwitchRow
				title={t("settings.general.autostartTray")}
				hint={t("settings.general.autostartTrayHint")}
				disabled={!ready || !desktop.autostart}
				checked={desktop.autostart && desktop.autostartTray}
				onChange={(next): void => setAutostart(desktop.autostart, next)}
			/>
		</>
	);
}
