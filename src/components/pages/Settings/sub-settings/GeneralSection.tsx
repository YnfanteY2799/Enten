import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { useSettingsSlice, type UiPrefs } from "@/stores/settingsStore.ts";

import type { Mode } from "@/types/common.ts";
import type { LocalePreference } from "@/utils/i18n/types.ts";
import type { ReactNode } from "react";

import SettingSection from "../parts/SettingSection.tsx";
import SegmentedRow from "@/components/ui/settings/SegmentedRow.tsx";
import BackupGroup from "../parts/backup/BackupGroup.tsx";
import TrayStartupGroup from "../parts/TrayStartupGroup.tsx";
import ClipboardGroup from "../parts/ClipboardGroup.tsx";
import ShortcutsGroup from "../parts/ShortcutsGroup.tsx";
import SpoilersGroup from "../parts/SpoilersGroup.tsx";
import FillerRow from "../parts/FillerRow.tsx";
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

/** How long an undo toast waits before a delete runs (F170). */
const UNDO_SECONDS: ReadonlyArray<UiPrefs["undoSeconds"]> = [5, 8, 15];

/**
 * General: language override, which mode Enten opens in, and how long Undo stays.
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
	const { value: ui, ready, patch } = useSettingsSlice("ui");

	return (
		<SettingSection title={title} mark={mark}>
			<SegmentedRow
				title={t("settings.general.locale")}
				hint={t("settings.general.localeHint")}
				value={preference}
				onChange={(next): void => setLocale(next)}
				options={LOCALE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
			/>

			<SegmentedRow
				title={t("settings.general.mode")}
				hint={t("settings.general.modeHint")}
				value={mode}
				onChange={(next): void => setMode(next)}
				options={MODE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
			/>

			<SegmentedRow
				disabled={!ready}
				title={t("settings.general.undoSeconds")}
				hint={t("settings.general.undoSecondsHint")}
				value={String(ui.undoSeconds)}
				onChange={(next): void => patch({ undoSeconds: Number(next) as UiPrefs["undoSeconds"] })}
				options={UNDO_SECONDS.map((seconds) => ({ value: String(seconds), label: t("settings.general.seconds", { seconds }) }))}
			/>

			<SpoilersGroup />
			<FillerRow />
			<BackupGroup />
			<TrayStartupGroup />
			<WhenDoneGroup />
			<ClipboardGroup />
			<ShortcutsGroup />
		</SettingSection>
	);
}
