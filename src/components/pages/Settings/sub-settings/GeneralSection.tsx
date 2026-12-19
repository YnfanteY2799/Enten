import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";

import type { Mode } from "@/components/ui/sidebar/utils/utils.ts";
import type { LocalePreference } from "@/utils/i18n/types.ts";
import type { ReactNode } from "react";

import SettingSection from "../parts/SettingSection.tsx";
import SettingRow from "../parts/SettingRow.tsx";
import TrayStartupGroup from "../parts/TrayStartupGroup.tsx";
import ClipboardGroup from "../parts/ClipboardGroup.tsx";
import ShortcutsGroup from "../parts/ShortcutsGroup.tsx";
import WhenDoneGroup from "../parts/WhenDoneGroup.tsx";

type GeneralSectionProps = {
	title: string;
	mark: string;
};

const LOCALE_OPTIONS: Array<{ value: LocalePreference; labelKey: string }> = [
	{ value: "system", labelKey: "settings.general.locale.system" },
	{ value: "en", labelKey: "settings.general.locale.en" },
	{ value: "es", labelKey: "settings.general.locale.es" },
];

const MODE_OPTIONS: Array<{ value: Mode; labelKey: string }> = [
	{ value: "anime", labelKey: "settings.general.mode.anime" },
	{ value: "manga", labelKey: "settings.general.mode.manga" },
];

/**
 * General: language override and which mode Enten opens in.
 *
 * @example
 * ```tsx
 * <GeneralSection title="General" mark="一般" />
 * ```
 */
export default function GeneralSection({ title, mark }: GeneralSectionProps): ReactNode {
	// Hooks
	const { preference, setLocale, t } = useIntl();
	const { mode, setMode } = useLayout();

	return (
		<SettingSection title={title} mark={mark}>
			<SettingRow title={t("settings.general.locale")} hint={t("settings.general.localeHint")}>
				<Segmented
					aria-label={t("settings.general.locale")}
					value={preference}
					onValueChange={(next): void => setLocale(next)}
					options={LOCALE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
				/>
			</SettingRow>

			<SettingRow title={t("settings.general.mode")} hint={t("settings.general.modeHint")}>
				<Segmented
					aria-label={t("settings.general.mode")}
					value={mode}
					onValueChange={(next): void => setMode(next)}
					options={MODE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
				/>
			</SettingRow>

			<TrayStartupGroup />
			<WhenDoneGroup />
			<ClipboardGroup />
			<ShortcutsGroup />
		</SettingSection>
	);
}
