import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import { useSettingsSlice, type SpoilerPrefs } from "@/stores/settingsStore.ts";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/** What the shield covers, in this order. */
const PARTS: ReadonlyArray<Exclude<keyof SpoilerPrefs, "enabled">> = ["hideTitles", "hideThumbnails", "hideSynopses", "revealNext"];

/**
 * The spoiler shield (F46) for every series. A single one can go its own way, under *More* on its page.
 *
 * @example
 * ```tsx
 * <SpoilersGroup />
 * ```
 */
export default function SpoilersGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value, ready, patch } = useSettingsSlice("spoilers");

	return (
		<>
			<SettingGroupTitle>{t("settings.spoilers.group")}</SettingGroupTitle>
			<SwitchRow
				disabled={!ready}
				checked={value.enabled}
				title={t("settings.spoilers.enabled")}
				hint={t("settings.spoilers.enabled.hint")}
				onChange={(enabled): void => patch({ enabled })}
			/>
			{PARTS.map((part) => (
				<SwitchRow
					key={part}
					disabled={!ready}
					checked={value[part]}
					title={t(`settings.spoilers.${part}`)}
					hint={t(`settings.spoilers.${part}.hint`)}
					onChange={(on): void => patch({ [part]: on })}
				/>
			))}
		</>
	);
}
