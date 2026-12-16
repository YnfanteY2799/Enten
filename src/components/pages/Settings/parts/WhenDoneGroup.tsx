import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import { useCallback, type ReactNode } from "react";
import { whenDoneSet, type WhenDoneAction } from "@/api/Desktop/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import { useSettingsSlice } from "../utils/netSettings.ts";
import SettingGroupTitle from "./SettingGroupTitle.tsx";
import SettingRow from "./SettingRow.tsx";

const ACTIONS: Array<{ value: WhenDoneAction; labelKey: string }> = [
	{ value: "none", labelKey: "settings.general.whenDone.none" },
	{ value: "sleep", labelKey: "settings.general.whenDone.sleep" },
	{ value: "shutdown", labelKey: "settings.general.whenDone.shutdown" },
	{ value: "quit", labelKey: "settings.general.whenDone.quit" },
];

/**
 * Settings → General → When downloads finish (F98). Also mirrored in the tray menu.
 *
 * @example
 * ```tsx
 * <WhenDoneGroup />
 * ```
 */
export default function WhenDoneGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value: desktop, ready, patch } = useSettingsSlice("desktop");

	// Memoized Functions
	const setAction = useCallback(
		(action: WhenDoneAction): void => {
			patch({ whenDone: action });
			if (isTauriRuntime()) {
				void whenDoneSet(action, desktop.whenDoneOnce).catch(() => {
					/* ignore */
				});
			}
		},
		[desktop.whenDoneOnce, patch],
	);

	const setOnce = useCallback(
		(once: boolean): void => {
			patch({ whenDoneOnce: once });
			if (isTauriRuntime()) {
				void whenDoneSet(desktop.whenDone, once).catch(() => {
					/* ignore */
				});
			}
		},
		[desktop.whenDone, patch],
	);

	return (
		<>
			<SettingGroupTitle>{t("settings.general.group.whenDone")}</SettingGroupTitle>
			<SettingRow title={t("settings.general.whenDone")} hint={t("settings.general.whenDoneHint")}>
				<Segmented
					aria-label={t("settings.general.whenDone")}
					value={desktop.whenDone}
					onValueChange={(next): void => setAction(next)}
					options={ACTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
					disabled={!ready}
				/>
			</SettingRow>
			<SettingRow title={t("settings.general.whenDoneOnce")} hint={t("settings.general.whenDoneOnceHint")}>
				<Switch
					disabled={!ready || desktop.whenDone === "none"}
					checked={desktop.whenDoneOnce}
					ariaLabel={t("settings.general.whenDoneOnce")}
					onCheckedChange={setOnce}
				/>
			</SettingRow>
		</>
	);
}
