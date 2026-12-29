import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import FoldersGroup from "../parts/library/FoldersGroup.tsx";
import MangaFilesGroup from "../parts/library/MangaFilesGroup.tsx";
import InfoFilesRow from "../parts/library/InfoFilesRow.tsx";
import PicturesRow from "../parts/library/PicturesRow.tsx";
import NamesGroup from "../parts/library/NamesGroup.tsx";
import ListExportRow from "../parts/library/ListExportRow.tsx";
import ListImportRow from "../parts/library/ListImportRow.tsx";
import CleanupRow from "../parts/library/CleanupRow.tsx";
import HealthRow from "../parts/library/HealthRow.tsx";
import StillsRows from "../parts/library/StillsRows.tsx";
import RebuildRow from "../parts/library/RebuildRow.tsx";
import SettingSection from "../parts/SettingSection.tsx";
import { useLayout } from "@/utils/hooks/useLayout.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import PillLink from "../parts/PillLink.tsx";

import type { ReactNode } from "react";

type LibrarySectionProps = { title: string; mark: string };

/**
 * Settings → Library (D-88): where the files are, how they are called, how manga is kept, what Enten writes beside them, and reading them all again. How the shelf looks stays under Appearance.
 *
 * @example
 * ```tsx
 * <LibrarySection title="Library" mark="書庫" />
 * ```
 */
export default function LibrarySection({ title, mark }: LibrarySectionProps): ReactNode {
	// Hooks
	const t = useT();
	const { mode } = useLayout();

	return (
		<SettingSection title={title} mark={mark}>
			<FoldersGroup key={mode} mode={mode} />
			<NamesGroup key={`names-${mode}`} mode={mode} />
			{mode === "manga" && <MangaFilesGroup />}
			<SettingGroupTitle>{t("settings.info.group")}</SettingGroupTitle>
			<InfoFilesRow />
			<SettingGroupTitle>{t("settings.rebuild.group")}</SettingGroupTitle>
			<HealthRow key={`health-${mode}`} mode={mode} />
			<CleanupRow key={`cleanup-${mode}`} mode={mode} />
			<RebuildRow key={`rebuild-${mode}`} mode={mode} />
			<PicturesRow />
			{mode === "anime" && (
				<>
					<SettingGroupTitle>{t("settings.stills.group")}</SettingGroupTitle>
					<StillsRows />
				</>
			)}
			<SettingGroupTitle>{t("settings.list.group")}</SettingGroupTitle>
			<ListExportRow key={`list-${mode}`} mode={mode} />
			<ListImportRow />
			<SettingGroupTitle>{t("settings.library.shelf")}</SettingGroupTitle>
			<SettingRow title={t("settings.library.looks")} hint={t("settings.library.looksHint")}>
				<PillLink to="/Settings?g=appearance">{t("settings.library.looksOpen")}</PillLink>
			</SettingRow>
		</SettingSection>
	);
}
