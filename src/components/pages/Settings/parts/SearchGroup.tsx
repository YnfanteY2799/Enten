import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * What the Search page shows beside its results: Plan to Watch / Read (F67), the library first and past searches (F168).
 *
 * @example
 * ```tsx
 * <SearchGroup />
 * ```
 */
export default function SearchGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value, ready, patch } = useSettingsSlice("search");

	return (
		<>
			<SettingGroupTitle>{t("settings.search.group")}</SettingGroupTitle>
			<SwitchRow
				disabled={!ready}
				checked={value.showPlanList}
				title={t("settings.search.plan")}
				hint={t("settings.search.plan.hint")}
				onChange={(showPlanList): void => patch({ showPlanList })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={value.libraryFirst}
				title={t("settings.search.library")}
				hint={t("settings.search.library.hint")}
				onChange={(libraryFirst): void => patch({ libraryFirst })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={value.recent}
				title={t("settings.search.recent")}
				hint={t("settings.search.recent.hint")}
				onChange={(recent): void => patch({ recent })}
			/>
		</>
	);
}
