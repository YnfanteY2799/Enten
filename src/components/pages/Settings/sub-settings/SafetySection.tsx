import { ShieldCheckIcon, ScalesIcon, ProhibitIcon } from "@phosphor-icons/react";
import SettingSection from "../parts/SettingSection.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";

import type { SafetyLevel } from "@/api/Safety/index.ts";
import type { ReactNode } from "react";

type SafetySectionProps = { title: string; mark: string };

const LEVEL_OPTIONS: Array<{ value: SafetyLevel; labelKey: string; Icon: typeof ScalesIcon }> = [
	{ value: "strict", labelKey: "settings.safety.level.strict", Icon: ShieldCheckIcon },
	{ value: "balanced", labelKey: "settings.safety.level.balanced", Icon: ScalesIcon },
	{ value: "off", labelKey: "settings.safety.level.off", Icon: ProhibitIcon },
];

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
				options={LEVEL_OPTIONS.map(({ value, labelKey, Icon }) => ({
					value,
					label: (
						<span className="inline-flex items-center gap-1.5">
							<Icon weight="bold" className="size-3.5" aria-hidden />
							{t(labelKey)}
						</span>
					),
				}))}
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
