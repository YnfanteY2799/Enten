import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * Whether filler and recaps are passed over (F27, F76), for every series that does not say otherwise in its filler guide.
 *
 * @example
 * ```tsx
 * <FillerRow />
 * ```
 */
export default function FillerRow(): ReactNode {
	// Hooks
	const t = useT();
	const { value, ready, patch } = useSettingsSlice("filler");

	return (
		<>
			<SettingGroupTitle>{t("settings.filler.group")}</SettingGroupTitle>
			<SwitchRow
				disabled={!ready}
				checked={value.skip}
				title={t("series.marks.skip")}
				hint={t("settings.filler.skip.hint")}
				onChange={(skip): void => patch({ skip })}
			/>
		</>
	);
}
