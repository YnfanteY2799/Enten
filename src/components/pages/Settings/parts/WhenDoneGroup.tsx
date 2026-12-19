import { whenDoneSet, type WhenDoneAction } from "@/api/Desktop/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useCallback, type ReactNode } from "react";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";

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
			<SegmentedRow
				title={t("settings.general.whenDone")}
				hint={t("settings.general.whenDoneHint")}
				disabled={!ready}
				value={desktop.whenDone}
				onChange={(next): void => setAction(next)}
				options={ACTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
			/>
			<SwitchRow
				title={t("settings.general.whenDoneOnce")}
				hint={t("settings.general.whenDoneOnceHint")}
				disabled={!ready || desktop.whenDone === "none"}
				checked={desktop.whenDoneOnce}
				onChange={setOnce}
			/>
		</>
	);
}
