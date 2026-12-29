import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { ReactNode } from "react";

/**
 * How manga files are kept (D-88): *Pack image folders* and *Prefer volumes*. Both are off, and only change what arrives from then on.
 *
 * @example
 * ```tsx
 * <MangaFilesGroup />
 * ```
 */
export default function MangaFilesGroup(): ReactNode {
	// Hooks
	const t = useT();
	const { value: library, ready, patch } = useSettingsSlice("library");

	return (
		<>
			<SettingGroupTitle>{t("settings.mangaFiles.group")}</SettingGroupTitle>
			<SwitchRow
				disabled={!ready}
				checked={library.packCbz}
				title={t("settings.mangaFiles.pack")}
				hint={t("settings.mangaFiles.packHint")}
				onChange={(packCbz): void => patch({ packCbz })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={library.preferVolumes}
				title={t("settings.mangaFiles.volumes")}
				hint={t("settings.mangaFiles.volumesHint")}
				onChange={(preferVolumes): void => patch({ preferVolumes })}
			/>
		</>
	);
}
