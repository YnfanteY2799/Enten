import SettingSection from "../parts/SettingSection.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { safetyLevelOptions } from "@/components/ui/settings/safetyLevels.tsx";

import type { ReactNode } from "react";

type SafetySectionProps = { title: string; mark: string };

/**
 * Safety (F31): policy level + scan-when-available, bound to `settings.safety`.
 *
 * Trap: Off still never auto-opens non-media — that rule is server-side. This pane only
 * edits `level` and `scanEnabled`; blocklists stay out until that UI exists.
 *
 * @example
 * ```tsx
 * <SafetySection title="Safety" mark="安全" />
 * ```
 */
export default function SafetySection({ title, mark }: SafetySectionProps): ReactNode {
	// Hooks
	const t = useT();
	const { value: safety, ready, patch: patchSafety } = useSettingsSlice("safety");

	return (
		<SettingSection title={title} mark={mark}>
			<SegmentedRow
				title={t("settings.safety.level")}
				hint={t("settings.safety.levelHint")}
				value={safety.level}
				disabled={!ready}
				onChange={(next): void => patchSafety({ level: next })}
				options={safetyLevelOptions(t)}
			/>

			<SwitchRow
				title={t("settings.safety.scan")}
				hint={t("settings.safety.scanHint")}
				disabled={!ready}
				checked={safety.scanEnabled}
				onChange={(next): void => patchSafety({ scanEnabled: next })}
			/>

			<p className="py-3 text-[12.5px] leading-relaxed text-muted-foreground">{t("settings.safety.note")}</p>
		</SettingSection>
	);
}
